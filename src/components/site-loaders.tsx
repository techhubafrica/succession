"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Lock, ShieldCheck, Sparkles } from "lucide-react";

const BOOT_KEY = "aegis-boot-v3";
const LOGO_SRC = "/brand/system-logo.jpg?v=4";

const BOOT_STAGES = [
  { at: 0, label: "Initializing Workforce Development & Continuity…" },
  { at: 32, label: "Securing institutional session & tenancy…" },
  { at: 66, label: "Loading succession & analytics modules…" },
  { at: 96, label: "Workspace ready" },
] as const;

function bootStageFor(pct: number): string {
  let current: string = BOOT_STAGES[0].label;
  for (const stage of BOOT_STAGES) {
    if (pct >= stage.at) current = stage.label;
  }
  return current;
}

/**
 * Reusable circular animated icon loader with blurred backdrop.
 * Used both during client-side route transitions and Next.js route-level `loading.tsx` fallbacks.
 */
export function CircularNavigationOverlay({ label = "Loading page" }: { label?: string }) {
  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label={label}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="aegis-nav-blur-overlay fixed inset-0 z-[85] grid place-items-center"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.88 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.92 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="relative grid h-24 w-24 place-items-center sm:h-28 sm:w-28"
      >
        {/* Soft ambient radial halo behind the circular icon */}
        <span
          aria-hidden
          className="aegis-nav-halo pointer-events-none absolute -inset-4 rounded-full"
        />

        {/* Frosted glass circular disc */}
        <span
          aria-hidden
          className="absolute inset-0 rounded-full border border-white/25 bg-[rgba(15,24,20,0.68)] shadow-[0_22px_60px_rgba(0,0,0,0.42)] backdrop-blur-xl"
        />

        {/* Outer smooth gradient circular spinner arc */}
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          className="aegis-spin-smooth absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id="aegisNavArc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#D76909" />
              <stop offset="55%" stopColor="#F4A657" />
              <stop offset="100%" stopColor="#1F8A4C" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="3.5"
          />
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="url(#aegisNavArc)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="96 182"
          />
        </svg>

        {/* Inner counter-rotating orbital ring */}
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          className="aegis-spin-reverse absolute inset-[8px] h-[calc(100%-16px)] w-[calc(100%-16px)]"
        >
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="rgba(196,242,222,0.42)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="18 14 6 14"
          />
        </svg>

        {/* Centered breathing circular brand emblem */}
        <div className="aegis-logo-breathe relative z-10 grid h-12 w-12 place-items-center overflow-hidden rounded-full ring-2 ring-white/25 shadow-lg sm:h-14 sm:w-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGO_SRC}
            alt="Workforce Development & Continuity"
            className="h-full w-full rounded-full object-cover"
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * First-visit website pre-loader with realistic staged boot telemetry,
 * orbital SVG progress crest, ambient atmospheric lighting, and smooth curtain exit.
 */
function WebsitePreloader({
  visible,
  progress,
}: {
  visible: boolean;
  progress: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const ringRadius = 54;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - clamped / 100);
  const done = clamped >= 98;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-label="Loading Workforce Development & Continuity platform"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.025, filter: "blur(6px)" }}
          transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          className="aegis-preloader fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden px-6 text-white"
        >
          {/* Subtle architectural grid & ambient radial light orbs */}
          <div className="aegis-preloader-grid pointer-events-none absolute inset-0" aria-hidden />
          <div className="aegis-preloader-orb-amber pointer-events-none absolute" aria-hidden />
          <div className="aegis-preloader-orb-emerald pointer-events-none absolute" aria-hidden />

          {/* Main centerpiece cardless sculptural crest */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex w-full max-w-sm flex-col items-center text-center"
          >
            {/* Orbital crest + SVG live progress ring */}
            <div className="relative grid h-36 w-36 place-items-center sm:h-40 sm:w-40">
              {/* Outer slowly rotating geometric dashed orbit */}
              <svg
                aria-hidden
                viewBox="0 0 140 140"
                className="aegis-spin-slow absolute inset-0 h-full w-full opacity-55"
              >
                <circle
                  cx="70"
                  cy="70"
                  r="66"
                  fill="none"
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="1"
                  strokeDasharray="4 8"
                />
                <circle cx="70" cy="4" r="2.6" fill="#F4A657" />
                <circle cx="70" cy="136" r="2.2" fill="#34D399" />
              </svg>

              {/* Real-time progress SVG arc */}
              <svg
                aria-hidden
                viewBox="0 0 128 128"
                className="absolute inset-2 h-[calc(100%-16px)] w-[calc(100%-16px)] -rotate-90"
              >
                <defs>
                  <linearGradient id="aegisBootRing" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#D76909" />
                    <stop offset="50%" stopColor="#F4A657" />
                    <stop offset="100%" stopColor="#1F8A4C" />
                  </linearGradient>
                </defs>
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#aegisBootRing)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  style={{ transition: "stroke-dashoffset 140ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                />
              </svg>

              {/* Elevated glassmorphic logo medallion */}
              <div className="aegis-logo-breathe relative z-10 grid h-20 w-20 place-items-center overflow-hidden rounded-full border border-white/25 bg-white/10 p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.5)] backdrop-blur-md sm:h-22 sm:w-22">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={LOGO_SRC}
                  alt="Aegis"
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>

            {/* Brand wordmark & institutional tagline */}
            <h1 className="display mt-6 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Workforce Development &amp; Continuity
            </h1>
            <p className="mt-1.5 text-[0.68rem] font-bold uppercase tracking-[0.26em] text-[#F4A657]">
              TechHubAfrica · Succession · Performance · Leave
            </p>

            {/* Realistic live progress bar + percentage readout */}
            <div className="mt-7 w-full max-w-[17.5rem]">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-white/80">
                  {done ? (
                    <CheckCircle2 size={13} className="shrink-0 text-emerald-400" />
                  ) : (
                    <span className="inline-block h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#F4A657]" />
                  )}
                  <span className="truncate">{bootStageFor(clamped)}</span>
                </span>
                <span className="shrink-0 font-mono text-[0.72rem] font-bold tabular-nums text-[#C4F2DE]">
                  {clamped}%
                </span>
              </div>

              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="aegis-preloader-bar h-full rounded-full"
                  style={{ width: `${clamped}%` }}
                />
              </div>
            </div>

            {/* Subtle platform capability pills */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-2 text-[0.66rem] font-medium text-white/60">
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                <Lock size={10} className="text-emerald-400" /> Encrypted
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                <ShieldCheck size={10} className="text-[#F4A657]" /> Isolated Tenancy
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1">
                <Sparkles size={10} className="text-[#C4F2DE]" /> AI-Assisted
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Tracks internal page navigations and shows the blurred circular icon overlay
 * until the next route finishes rendering.
 */
function NavigationObserver({ suppress }: { suppress: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [navigating, setNavigating] = useState(false);
  const startedAtRef = useRef<number>(0);
  const safetyTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const prevRouteRef = useRef<string>(routeKey);
  const suppressRef = useRef(suppress);
  suppressRef.current = suppress;

  const clearTimers = useCallback(() => {
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const beginNavigation = useCallback(() => {
    if (suppressRef.current) return;
    clearTimers();
    startedAtRef.current = Date.now();
    setNavigating(true);
    // Safety cap so a cancelled navigation or file download never traps the overlay
    safetyTimerRef.current = window.setTimeout(() => {
      setNavigating(false);
    }, 8000);
  }, [clearTimers]);

  // Hide smoothly once the route actually completes
  useEffect(() => {
    if (prevRouteRef.current === routeKey) return;
    prevRouteRef.current = routeKey;
    if (!navigating) return;

    const elapsed = Date.now() - startedAtRef.current;
    const minVisibleMs = 260;
    const remaining = Math.max(0, minVisibleMs - elapsed);
    clearTimers();
    hideTimerRef.current = window.setTimeout(() => {
      setNavigating(false);
    }, remaining);
  }, [routeKey, navigating, clearTimers]);

  // Listen to internal link clicks, programmatic history.pushState, and browser back/forward
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (event.defaultPrevented) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") ?? "";
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:") || rawHref.startsWith("javascript:")) {
        return;
      }

      let dest: URL;
      try {
        dest = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (dest.origin !== window.location.origin) return;
      if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;

      beginNavigation();
    }

    function handlePopState() {
      beginNavigation();
    }

    const originalPushState = window.history.pushState.bind(window.history);
    window.history.pushState = function patchedPushState(
      data: unknown,
      unused: string,
      url?: string | URL | null,
    ) {
      if (url) {
        try {
          const dest = new URL(String(url), window.location.href);
          if (
            dest.origin === window.location.origin &&
            (dest.pathname !== window.location.pathname || dest.search !== window.location.search)
          ) {
            beginNavigation();
          }
        } catch {
          // ignore malformed URL
        }
      }
      return originalPushState(data, unused, url);
    };

    document.addEventListener("click", handleClick, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("click", handleClick, true);
      window.removeEventListener("popstate", handlePopState);
      window.history.pushState = originalPushState;
      clearTimers();
    };
  }, [beginNavigation, clearTimers]);

  return (
    <AnimatePresence>
      {navigating && !suppress && <CircularNavigationOverlay />}
    </AnimatePresence>
  );
}

/**
 * Global site loader host mounted once in RootLayout.
 * 1. Shows the redesigned realistic pre-loader on initial website load (once per session).
 * 2. Shows the circular animated icon with blurred background on every page navigation.
 */
export function SiteLoaders() {
  const [booting, setBooting] = useState(true);
  const [progress, setProgress] = useState(8);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(BOOT_KEY) === "1") {
        setBooting(false);
        return;
      }
    } catch {
      // sessionStorage unavailable (e.g., restricted private mode)
    }

    let frameId = 0;
    let finishTimer = 0;
    const started = performance.now();
    const minDuration = 1280; // Crisp, realistic first-visit feel (~1.3s + smooth fade)
    let pageReady = document.readyState === "complete";

    const onLoad = () => {
      pageReady = true;
    };
    if (!pageReady) {
      window.addEventListener("load", onLoad, { once: true });
    }
    if (document.fonts && typeof document.fonts.ready?.then === "function") {
      void document.fonts.ready.then(() => {
        if (document.readyState !== "loading") pageReady = true;
      });
    }

    const tick = (now: number) => {
      const elapsed = now - started;
      const ratio = Math.min(1, elapsed / minDuration);
      // Smooth ease-out curve that holds around 92% if assets are still loading, then completes to 100%
      const eased = 1 - Math.pow(1 - ratio, 2.6);
      const cap = pageReady ? 100 : 92;
      const next = Math.min(cap, Math.max(8, eased * 100));
      setProgress(next);

      if (ratio >= 1 && (pageReady || elapsed >= 2600)) {
        setProgress(100);
        finishTimer = window.setTimeout(() => {
          setBooting(false);
          try {
            window.sessionStorage.setItem(BOOT_KEY, "1");
          } catch {
            // ignore
          }
        }, 220);
        return;
      }
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(finishTimer);
      window.removeEventListener("load", onLoad);
    };
  }, []);

  return (
    <>
      <WebsitePreloader visible={booting} progress={progress} />
      <Suspense fallback={null}>
        <NavigationObserver suppress={booting} />
      </Suspense>
    </>
  );
}
