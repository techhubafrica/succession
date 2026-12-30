"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Trash2,
  Upload,
  UserMinus,
} from "lucide-react";
import { uploadEmployeeCvAction } from "@/lib/actions";
import { collectLegacyHolderAlerts, computeRetirementProfile, DEFAULT_RETIREMENT_AGE } from "@/lib/retirement";
import { useWorkspace } from "@/components/workspace/state";
import type { Person } from "@/lib/types";

export function LegacyRetirementAlertsPanel({
  compact = false,
  onOpenPerson,
}: {
  compact?: boolean;
  onOpenPerson?: (personId: string) => void;
}) {
  const { data } = useWorkspace();
  const retirementAge = data.tenant.settings?.retirementAge ?? DEFAULT_RETIREMENT_AGE;
  const alerts = useMemo(() => collectLegacyHolderAlerts(data), [data]);

  if (alerts.length === 0) return null;

  const shown = compact ? alerts.slice(0, 5) : alerts;
  const retiringCount = alerts.filter((a) => a.kind === "retiring").length;
  const departedCount = alerts.filter((a) => a.kind === "departed").length;

  return (
    <section
      aria-label="Legacy holder retirement and departure alerts"
      className="rounded-3xl border border-amber-500/35 bg-[color-mix(in_oklab,#D76909_6%,var(--surface))] p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#D76909]/15 text-[#D76909]">
            <CalendarClock size={20} />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-[var(--ink)]">
              Legacy Holder Retirement &amp; Departure Alerts
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Tracking statutory retirement age ({retirementAge} yrs) and departed holders — {retiringCount} approaching retirement, {departedCount} departed.
            </p>
          </div>
        </div>
        <Link href="/app/succession" className="btn ghost slim">
          Open Succession Plan
        </Link>
      </div>

      <div className="mt-4 grid gap-2.5 md:grid-cols-2">
        {shown.map((alert) => {
          const isDeparted = alert.kind === "departed";
          const isCritical = alert.severity === "critical";
          return (
            <div
              key={alert.id}
              className={`flex flex-col justify-between gap-2 rounded-2xl border p-3.5 ${
                isCritical
                  ? "border-[var(--danger)]/35 bg-[color-mix(in_oklab,var(--danger)_5%,var(--surface))]"
                  : "border-amber-500/30 bg-[var(--surface)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isDeparted ? (
                      <span className="pill bad inline-flex items-center gap-1 !text-[0.66rem]">
                        <UserMinus size={11} /> Left Company · {alert.monthYear}
                      </span>
                    ) : (
                      <span className={`pill ${isCritical ? "bad" : "wait"} inline-flex items-center gap-1 !text-[0.66rem]`}>
                        <AlertTriangle size={11} /> Retiring {alert.monthYear}
                      </span>
                    )}
                    {alert.roleId && (
                      <span className="pill info !text-[0.66rem]">Legacy Holder</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-[var(--ink)]">
                    {onOpenPerson && !isDeparted ? (
                      <button
                        type="button"
                        className="text-left hover:text-[var(--primary)] hover:underline"
                        onClick={() => onOpenPerson(alert.personId)}
                      >
                        {alert.personName}
                      </button>
                    ) : (
                      alert.personName
                    )}
                    <span className="font-normal text-[var(--muted)]"> · {alert.roleTitle}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {alert.unitName} · {alert.detail}
                  </p>
                </div>
              </div>
              {alert.roleId && (
                <div className="flex items-center justify-between border-t border-[var(--line)] pt-2 text-[0.72rem]">
                  <span className={alert.readySuccessorCount > 0 ? "font-semibold text-emerald-700 dark:text-emerald-400" : "font-semibold text-[var(--danger)]"}>
                    {alert.readySuccessorCount > 0
                      ? `${alert.readySuccessorCount} ready-now successor${alert.readySuccessorCount === 1 ? "" : "s"} mapped`
                      : "No ready-now successor mapped yet"}
                  </span>
                  <Link href="/app/succession" className="font-bold text-[var(--primary)] hover:underline">
                    Review Bench →
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function EmployeeCvCard({
  person,
  canEdit,
  title = "Curriculum Vitae (CV)",
}: {
  person: Person;
  canEdit: boolean;
  title?: string;
}) {
  const { setData } = useWorkspace();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setMsg({ tone: "err", text: "CV file must be under 4 MB." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const res = await uploadEmployeeCvAction({
        personId: person.id,
        fileName: file.name,
        dataUrl,
        mimeType: file.type || "application/pdf",
      });
      if (!res.ok) {
        setMsg({ tone: "err", text: res.error || "Could not upload CV." });
      } else {
        setData(res.snapshot);
        setMsg({ tone: "ok", text: `CV "${file.name}" uploaded successfully.` });
      }
    } catch (err) {
      setMsg({ tone: "err", text: err instanceof Error ? err.message : "Could not upload CV." });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setMsg(null);
    const res = await uploadEmployeeCvAction({
      personId: person.id,
      fileName: "",
      dataUrl: "",
      remove: true,
    });
    setBusy(false);
    if (!res.ok) {
      setMsg({ tone: "err", text: res.error || "Could not remove CV." });
    } else {
      setData(res.snapshot);
      setMsg({ tone: "ok", text: "CV removed." });
    }
  }

  const retirement = computeRetirementProfile(person.dateOfBirth);

  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#0E7A40]/12 text-[#0E7A40] dark:text-[#4ADE80]">
            <FileText size={17} />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">{title}</h3>
            <p className="text-xs text-[var(--muted)]">
              {person.cvFileName
                ? `Uploaded ${person.cvUploadedAt ? new Date(person.cvUploadedAt).toLocaleDateString() : ""}`
                : "Upload PDF, DOC, or DOCX resume (max 4 MB)"}
            </p>
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.txt"
              className="hidden"
              onChange={(e) => void handleFile(e)}
            />
            <button
              type="button"
              className="btn slim"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {person.cvFileName ? "Replace CV" : "Upload CV"}
            </button>
          </div>
        )}
      </div>

      {person.cvFileName && person.cvDataUrl ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0E7A40]/25 bg-[var(--surface)] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0 text-[#0E7A40] dark:text-[#4ADE80]" />
            <span className="truncate text-xs font-semibold text-[var(--ink)]">{person.cvFileName}</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={person.cvDataUrl}
              download={person.cvFileName}
              className="btn ghost slim !text-xs"
            >
              <Download size={13} /> Download
            </a>
            {canEdit && (
              <button
                type="button"
                className="btn ghost slim !border-[var(--danger)]/35 !text-xs !text-[var(--danger)]"
                disabled={busy}
                onClick={() => void handleRemove()}
              >
                <Trash2 size={13} /> Remove
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-[var(--muted)]">No CV uploaded yet.</p>
      )}

      {retirement && (
        <p className="text-[0.72rem] text-[var(--muted)]">
          Age: <strong className="text-[var(--ink)]">{retirement.ageYears} yrs</strong> · Projected Retirement:{" "}
          <strong className="text-[var(--ink)]">{retirement.retirementLabel}</strong> ({retirement.countdownLabel})
        </p>
      )}

      {msg && (
        <p
          className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
            msg.tone === "ok"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "bg-[var(--danger)]/10 text-[var(--danger)]"
          }`}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
