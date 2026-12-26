"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, CheckCircle2, Loader2, Search, Sparkles, X } from "lucide-react";
import { useWorkspace } from "@/components/workspace/state";
import type { PublicOrgSummary } from "@/lib/actions";

function orgInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "OR";
}

export function JoinInstitutionCard() {
  const { data, setData, user } = useWorkspace();
  const router = useRouter();
  const account = data.users.find((u) => u.id === user.id);

  // Only show for personal / unlinked accounts (not super_admin, not institution_admin, and not already linked)
  const isUnlinkedPersonal =
    user.role !== "super_admin" &&
    user.role !== "institution_admin" &&
    Boolean(account) &&
    (!account?.linkedOrgId || Boolean(account?.pendingOrgName));

  const [query, setQuery] = useState(account?.pendingOrgName ?? "");
  const [results, setResults] = useState<PublicOrgSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState<PublicOrgSummary | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setPopupOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    if (!isUnlinkedPersonal || selectedOrg) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/public/orgs?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active) return;
          setResults(Array.isArray(json?.orgs) ? json.orgs : []);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isUnlinkedPersonal, query, selectedOrg]);

  if (!isUnlinkedPersonal && !success) return null;

  async function handleJoin() {
    if (!selectedOrg || joining) return;
    setJoining(true);
    setError("");
    try {
      const res = await fetch("/api/workspace/join-org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          orgId: selectedOrg.id,
          jobTitle: account?.pendingJobTitle,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.snapshot) {
        setError(json?.error || "Could not join that institution.");
        setJoining(false);
        return;
      }
      setData(json.snapshot);
      setSuccess(json.message || `Request sent to ${selectedOrg.name}!`);
      setJoining(false);
      if (json.pendingApproval) {
        window.location.reload();
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
      setJoining(false);
    }
  }

  if (success) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3.5 text-sm text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 size={18} className="shrink-0" />
        <span className="font-semibold">{success}</span>
      </div>
    );
  }

  return (
    <section className="glass rounded-3xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] px-2.5 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
            <Sparkles size={12} /> Connect to Your Institution
          </span>
          <h2 className="text-lg font-bold text-[var(--ink)]">
            {account?.pendingOrgName
              ? `Waiting for ${account.pendingOrgName} — or join a registered institution now`
              : "Find and join your company or institution"}
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-[var(--muted)]">
            Type your institution&apos;s name below — if it exists on Aegis, it will pop up immediately so you can join. If your employer hasn&apos;t registered yet, you&apos;ll also be linked automatically as soon as they join and import their employee list matching your email or name.
          </p>
        </div>

        <div ref={boxRef} className="relative w-full lg:max-w-md">
          {selectedOrg ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-[var(--surface)] p-3">
              <div className="flex min-w-0 items-center gap-2.5">
                {selectedOrg.logoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={selectedOrg.logoUrl} alt={selectedOrg.name} className="h-9 w-9 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                    style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                  >
                    {orgInitials(selectedOrg.name)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--ink)]">{selectedOrg.name}</p>
                  <p className="truncate text-xs text-[var(--muted)]">
                    {selectedOrg.industry} · {selectedOrg.country}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => void handleJoin()}
                  className="btn slim !min-h-[36px] !rounded-xl"
                >
                  {joining ? <Loader2 size={14} className="animate-spin" /> : <Building2 size={14} />}
                  <span>{joining ? "Joining…" : "Join Institution"}</span>
                </button>
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => {
                    setSelectedOrg(null);
                    setPopupOpen(true);
                  }}
                  className="icon-btn grid"
                  aria-label="Clear selection"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          ) : (
            <div className="relative">
              <span className="leading-icon-wrap">
                <span className="leading-icon" aria-hidden>
                  {searching ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
                </span>
                <input
                  className="field leading-icon-input bg-[var(--surface)]"
                  value={query}
                  placeholder="Type your institution or company name…"
                  onFocus={() => {
                    if (query.trim()) setPopupOpen(true);
                  }}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPopupOpen(true);
                    setError("");
                  }}
                />
              </span>

              {/* Popup ONLY appears when matching registered institutions exist in the system */}
              <AnimatePresence>
                {popupOpen && query.trim().length > 0 && results.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 top-[calc(100%+0.4rem)] z-30 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
                    role="listbox"
                    aria-label="Matching institutions on Aegis"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-3.5 py-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                      <span>Exists on Aegis — select to join</span>
                      <span>{results.length} found</span>
                    </div>
                    <div className="max-h-56 divide-y divide-[var(--line)] overflow-auto">
                      {results.map((org) => (
                        <button
                          key={org.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => {
                            setSelectedOrg(org);
                            setQuery(org.name);
                            setPopupOpen(false);
                          }}
                          className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                        >
                          {org.logoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={org.logoUrl} alt={org.name} className="h-8 w-8 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                              style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                            >
                              {orgInitials(org.name)}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[var(--ink)]">{org.name}</p>
                            <p className="truncate text-xs text-[var(--muted)]">
                              {org.industry} · {org.country}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[0.68rem] font-bold text-emerald-700 dark:text-emerald-300">
                            Join
                          </span>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {popupOpen && query.trim().length >= 2 && !searching && results.length === 0 && (
                <p className="mt-1.5 text-[0.72rem] text-[var(--muted)]">
                  No registered institution matches &ldquo;{query.trim()}&rdquo; yet. Once they register and import their employee list, you&apos;ll be connected automatically.
                </p>
              )}
            </div>
          )}

          {error && (
            <p className="mt-2 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-1.5 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
