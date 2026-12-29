"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, LogOut, ShieldCheck } from "lucide-react";
import { resolvePlatformConfig } from "@/lib/suite";
import { useWorkspace } from "@/components/workspace/state";

const ACTIVITY_EVENTS = [
  "mousemove",
  "mousedown",
  "keydown",
  "scroll",
  "touchstart",
  "pointerdown",
  "click",
] as const;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Monitors real user inactivity across tabs.
 * When a user steps away without signing out:
 * 1. Shows a countdown warning modal before the timeout expires.
 * 2. Automatically clears the session cookie via /api/auth/logout and redirects
 *    straight back to the user's own login door (/portal/<code>, /admin, or /login) with ?timeout=1.
 */
export function IdleSessionGuard() {
  const { data, user } = useWorkspace();
  const cfg = resolvePlatformConfig(data.platformConfig);
  const timeoutMinutes = Math.min(240, Math.max(1, cfg.idleTimeoutMinutes || 15));
  const timeoutMs = timeoutMinutes * 60 * 1000;
  const warningWindowSec = Math.min(60, Math.max(15, Math.floor((timeoutMs / 1000) * 0.25)));

  const activityKey = `aegis-last-activity:${user.id}`;
  const logoutKey = `aegis-idle-logout:${user.id}`;

  const lastActivityRef = useRef<number>(Date.now());
  const lastTouchWriteRef = useRef<number>(0);
  const lastKeepaliveRef = useRef<number>(Date.now());
  const loggingOutRef = useRef<boolean>(false);

  const [warningRemainingSec, setWarningRemainingSec] = useState<number | null>(null);
  const [stayingBusy, setStayingBusy] = useState(false);

  const fallbackLoginUrl =
    user.loginOrigin
      ? `${user.loginOrigin}${user.loginOrigin.includes("?") ? "&" : "?"}timeout=1`
      : user.role === "super_admin"
        ? "/admin?timeout=1"
        : "/login?timeout=1";

  const triggerLogout = useCallback(
    async (reason: "timeout" | "manual") => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      try {
        window.localStorage.setItem(logoutKey, String(Date.now()));
      } catch {
        // ignore storage errors
      }
      const surface = user.role === "super_admin" ? "platform" : "workspace";
      try {
        const res = await fetch("/api/auth/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-aegis-surface": surface },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ reason, surface }),
        });
        const json = await res.json().catch(() => null);
        const dest = typeof json?.redirectTo === "string" && json.redirectTo ? json.redirectTo : fallbackLoginUrl;
        window.location.assign(dest);
      } catch {
        window.location.assign(fallbackLoginUrl);
      }
    },
    [fallbackLoginUrl, logoutKey, user.role],
  );

  const recordActivity = useCallback(() => {
    if (loggingOutRef.current) return;
    const now = Date.now();
    // Do not auto-dismiss the warning modal on tiny accidental mouse movement; require clicking "Stay Signed In"
    if (timeoutMs - (now - lastActivityRef.current) <= warningWindowSec * 1000) {
      return;
    }
    lastActivityRef.current = now;
    if (now - lastTouchWriteRef.current >= 2000) {
      lastTouchWriteRef.current = now;
      try {
        window.localStorage.setItem(activityKey, String(now));
      } catch {
        // ignore
      }
    }
  }, [activityKey, timeoutMs, warningWindowSec]);

  const staySignedIn = useCallback(async () => {
    setStayingBusy(true);
    const now = Date.now();
    lastActivityRef.current = now;
    lastKeepaliveRef.current = now;
    setWarningRemainingSec(null);
    try {
      window.localStorage.setItem(activityKey, String(now));
    } catch {
      // ignore
    }
    try {
      const surface = user.role === "super_admin" ? "platform" : "workspace";
      const res = await fetch("/api/auth/keepalive", {
        method: "POST",
        headers: { "x-aegis-surface": surface },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status === 401) {
        await triggerLogout("timeout");
        return;
      }
    } catch {
      // ignore transient network glitches
    } finally {
      setStayingBusy(false);
    }
  }, [activityKey, triggerLogout, user.role]);

  useEffect(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    lastKeepaliveRef.current = now;
    try {
      window.localStorage.setItem(activityKey, String(now));
    } catch {
      // ignore
    }

    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === activityKey && event.newValue) {
        const ts = Number(event.newValue);
        if (Number.isFinite(ts) && ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          setWarningRemainingSec(null);
        }
      } else if (event.key === logoutKey && event.newValue) {
        window.location.assign(fallbackLoginUrl);
      }
    };
    window.addEventListener("storage", onStorage);

    const checkIdle = () => {
      if (loggingOutRef.current) return;
      const currentNow = Date.now();
      const elapsed = currentNow - lastActivityRef.current;
      const remainingMs = timeoutMs - elapsed;

      if (remainingMs <= 0) {
        setWarningRemainingSec(0);
        void triggerLogout("timeout");
        return;
      }

      const remainingSec = Math.ceil(remainingMs / 1000);
      if (remainingSec <= warningWindowSec) {
        setWarningRemainingSec(remainingSec);
      } else {
        setWarningRemainingSec((prev) => (prev !== null ? null : prev));
        // Periodically refresh server-side session activity ONLY while user has been recently active
        const keepaliveInterval = Math.min(120_000, Math.max(20_000, Math.floor(timeoutMs / 3)));
        if (currentNow - lastKeepaliveRef.current >= keepaliveInterval && elapsed < keepaliveInterval) {
          lastKeepaliveRef.current = currentNow;
          const surface = user.role === "super_admin" ? "platform" : "workspace";
          void fetch("/api/auth/keepalive", {
            method: "POST",
            headers: { "x-aegis-surface": surface },
            credentials: "same-origin",
            cache: "no-store",
          }).then((res) => {
            if (res.status === 401) {
              void triggerLogout("timeout");
            }
          }).catch(() => undefined);
        }
      }
    };

    const intervalId = window.setInterval(checkIdle, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") checkIdle();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", checkIdle);

    return () => {
      window.clearInterval(intervalId);
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, recordActivity);
      }
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", checkIdle);
    };
  }, [activityKey, fallbackLoginUrl, logoutKey, recordActivity, timeoutMs, triggerLogout, user.role, warningWindowSec]);

  if (warningRemainingSec === null) return null;

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-timeout-title"
    >
      <div className="glass pop-in w-full max-w-md space-y-4 rounded-3xl border border-amber-500/40 bg-[var(--surface)] p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Clock size={22} />
          </span>
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400">
              Session Inactivity Timeout
            </p>
            <h2 id="idle-timeout-title" className="mt-0.5 text-lg font-bold text-[var(--ink)]">
              Still working in Aegis?
            </h2>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-[var(--muted)]">
          For your security, you will be automatically signed out after{" "}
          <strong className="text-[var(--ink)]">
            {timeoutMinutes} minute{timeoutMinutes === 1 ? "" : "s"}
          </strong>{" "}
          of inactivity and returned to your login page.
        </p>

        <div className="flex items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--bg)]/60 px-4 py-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Auto sign-out in
          </span>
          <span className="font-mono text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {formatCountdown(warningRemainingSec)}
          </span>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            className="btn ghost slim !rounded-xl"
            onClick={() => void triggerLogout("manual")}
          >
            <LogOut size={14} /> Sign Out Now
          </button>
          <button
            type="button"
            disabled={stayingBusy}
            className="btn slim !rounded-xl !px-5"
            onClick={() => void staySignedIn()}
          >
            <ShieldCheck size={14} /> {stayingBusy ? "Refreshing…" : "Stay Signed In"}
          </button>
        </div>
      </div>
    </div>
  );
}
