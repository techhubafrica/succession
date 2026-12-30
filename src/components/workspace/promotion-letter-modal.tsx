"use client";

import { useState } from "react";
import { Check, Download, FileText, Paperclip, Send, Upload, X } from "lucide-react";
import {
  acknowledgePromotionLetterAction,
  decidePromotionAction,
  sendPromotionLetterToEmployeeAction,
  submitPromotionLetterAction,
} from "@/lib/actions";
import { Face, Modal, ago } from "@/components/workspace/console";
import { fullName } from "@/lib/scope";
import type { Person, Promotion, Snapshot } from "@/lib/types";

const MAX_LETTER_BYTES = 3_500_000;
const ACCEPTED_TYPES = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt";

export function PromotionLetterModal({
  open,
  onClose,
  people,
  defaultPersonId,
  canSelectPerson,
  onSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  people: Person[];
  defaultPersonId?: string;
  canSelectPerson: boolean;
  onSubmitted: (snapshot: Snapshot, message: string) => void;
}) {
  const [personId, setPersonId] = useState(defaultPersonId || people[0]?.id || "");
  const [toTitle, setToTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [letterBody, setLetterBody] = useState("");
  const [letterName, setLetterName] = useState("");
  const [letterDataUrl, setLetterDataUrl] = useState("");
  const [sendToEmployee, setSendToEmployee] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activePersonId = canSelectPerson ? (personId || defaultPersonId || people[0]?.id || "") : (defaultPersonId || "");
  const selectedPerson = people.find((p) => p.id === activePersonId);

  function resetForm() {
    setToTitle("");
    setNotes("");
    setLetterBody("");
    setLetterName("");
    setLetterDataUrl("");
    setError("");
  }

  function handleFileChange(file: File | null) {
    setError("");
    if (!file) {
      setLetterName("");
      setLetterDataUrl("");
      return;
    }
    if (file.size > MAX_LETTER_BYTES) {
      setError("File is too large. Please upload a promotion letter under 3.5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result.startsWith("data:")) {
        setError("Could not read that file. Please try another PDF, Word document, or image.");
        return;
      }
      setLetterName(file.name);
      setLetterDataUrl(result);
    };
    reader.onerror = () => {
      setError("Could not read the selected file.");
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!toTitle.trim() || toTitle.trim().length < 2) {
      setError("Enter the proposed promotion role or title.");
      return;
    }
    if (!letterBody.trim() && !letterDataUrl) {
      setError("Attach a promotion letter file or write your promotion letter.");
      return;
    }
    setBusy(true);
    const result = await submitPromotionLetterAction({
      personId: activePersonId || undefined,
      toTitle: toTitle.trim(),
      notes: notes.trim() || undefined,
      letterBody: letterBody.trim() || undefined,
      letterName: letterName || undefined,
      letterDataUrl: letterDataUrl || undefined,
      sendToEmployee,
    });
    setBusy(false);
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not submit promotion letter.");
      return;
    }
    resetForm();
    onSubmitted(
      result.snapshot,
      sendToEmployee ? "Promotion letter sent to employee and logged for approval." : "Promotion letter submitted for approval.",
    );
    onClose();
  }

  if (!open) return null;

  return (
    <Modal onClose={() => { if (!busy) onClose(); }} title="Issue Promotion Letter for Approval">
      <form className="grid gap-3.5" onSubmit={handleSubmit}>
        <p className="text-xs text-[var(--muted)]">
          HR and Executive leadership can upload an official promotion letter document or write the promotion letter below for final approval.
        </p>

        {canSelectPerson && people.length > 0 && (
          <label className="field-label">
            Employee *
            <select
              className="field"
              value={activePersonId}
              onChange={(e) => setPersonId(e.target.value)}
              required
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {fullName(person)} — {person.title}
                </option>
              ))}
            </select>
          </label>
        )}

        {selectedPerson && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-3 py-2 text-xs">
            <Face name={fullName(selectedPerson)} src={selectedPerson.avatarDataUrl} size={30} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-[var(--ink)]">{fullName(selectedPerson)}</p>
              <p className="truncate text-[var(--muted)]">Current Role: {selectedPerson.title}</p>
            </div>
          </div>
        )}

        <label className="field-label">
          Proposed Role / Target Title *
          <input
            className="field"
            value={toTitle}
            onChange={(e) => setToTitle(e.target.value)}
            placeholder="e.g. Senior Operations Manager"
            required
          />
        </label>

        <div className="space-y-1.5">
          <span className="field-label block">Attach Promotion Letter (PDF, DOC, DOCX, Image, or TXT)</span>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)]/45 p-3">
            <label className="btn ghost slim cursor-pointer">
              <Upload size={14} /> {letterName ? "Replace File" : "Upload Promotion Letter"}
              <input
                type="file"
                accept={ACCEPTED_TYPES}
                className="sr-only"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
            </label>
            {letterName ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]">
                <Paperclip size={12} className="text-[var(--primary)]" />
                <span className="max-w-[220px] truncate">{letterName}</span>
                <button
                  type="button"
                  className="text-[var(--muted)] hover:text-[var(--danger)]"
                  aria-label="Remove attached file"
                  onClick={() => handleFileChange(null)}
                >
                  <X size={12} />
                </button>
              </span>
            ) : (
              <span className="text-xs text-[var(--muted)]">Optional if you write the letter below (max 3.5 MB)</span>
            )}
          </div>
        </div>

        <label className="field-label">
          Promotion Letter Content
          <textarea
            className="field"
            rows={5}
            value={letterBody}
            onChange={(e) => setLetterBody(e.target.value)}
            placeholder="Write your formal promotion request / letter detailing achievements, readiness, and justification..."
          />
        </label>

        <label className="field-label">
          Summary Notes (Optional)
          <input
            className="field"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Brief summary for approvers"
          />
        </label>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#0E7A40]/25 bg-[#0E7A40]/5 px-3 py-2 text-xs font-semibold text-[var(--ink)]">
          <input
            type="checkbox"
            className="h-4 w-4 rounded accent-[#0E7A40]"
            checked={sendToEmployee}
            onChange={(e) => setSendToEmployee(e.target.checked)}
          />
          Send promotion letter directly to the employee now (notifies employee in their workspace)
        </label>

        {error && (
          <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-xs font-medium text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy}>
            <Send size={14} /> {busy ? "Submitting…" : "Submit For Approval"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PromotionCard({
  row,
  person,
  canDecide,
  isRecipient = false,
  onDecided,
  onError,
}: {
  row: Promotion;
  person?: Person;
  canDecide: boolean;
  isRecipient?: boolean;
  onDecided: (snapshot: Snapshot, message: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const statusTone =
    row.status === "approved" ? "ok" : row.status === "declined" ? "bad" : "wait";
  const statusLabel =
    row.status === "approved" ? "Approved" : row.status === "declined" ? "Declined" : "Pending Approval";

  async function decide(status: "approved" | "declined") {
    setBusy(true);
    const result = await decidePromotionAction(row.id, status);
    setBusy(false);
    if (!result.ok || !result.snapshot) {
      onError(result.error ?? `Could not ${status === "approved" ? "approve" : "decline"} promotion.`);
      return;
    }
    onDecided(result.snapshot, status === "approved" ? "Promotion approved." : "Promotion declined.");
  }

  async function sendToEmployeeNow() {
    setBusy(true);
    const result = await sendPromotionLetterToEmployeeAction(row.id);
    setBusy(false);
    if (!result.ok) {
      onError(result.error ?? "Could not send promotion letter to employee.");
      return;
    }
    onDecided(result.snapshot, `Promotion letter sent to ${fullName(person)}.`);
  }

  async function acknowledgeNow() {
    setBusy(true);
    const result = await acknowledgePromotionLetterAction(row.id);
    setBusy(false);
    if (!result.ok) {
      onError(result.error ?? "Could not acknowledge promotion letter.");
      return;
    }
    onDecided(result.snapshot, "Promotion letter acknowledged.");
  }

  return (
    <article className="glass space-y-2.5 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Face name={fullName(person)} src={person?.avatarDataUrl} size={38} />
          <div className="min-w-0">
            <p className="font-semibold text-[var(--ink)]">
              {fullName(person)} · {row.fromTitle} → {row.toTitle}
            </p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Eligibility {row.eligibility}%
              {row.submittedAt ? ` · Submitted ${ago(row.submittedAt)}` : ""}
              {row.reviewedBy ? ` · Reviewed by ${row.reviewedBy}` : ""}
            </p>
          </div>
        </div>
        <span className={`pill ${statusTone}`}>{statusLabel}</span>
      </div>

      {row.notes && <p className="text-sm text-[var(--ink)]">{row.notes}</p>}

      {(row.letterName || row.letterBody) && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <FileText size={13} className="text-[var(--primary)]" />
              Promotion Letter{row.letterName ? `: ${row.letterName}` : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {row.letterBody && (
                <button
                  type="button"
                  className="text-xs font-semibold text-[var(--primary)] hover:underline"
                  onClick={() => setExpanded((prev) => !prev)}
                >
                  {expanded ? "Hide Letter" : "Read Letter"}
                </button>
              )}
              {row.letterDataUrl && (
                <a
                  href={row.letterDataUrl}
                  download={row.letterName || "promotion-letter"}
                  className="btn ghost slim !py-1 !text-xs"
                >
                  <Download size={12} /> Download Letter
                </a>
              )}
            </div>
          </div>
          {row.letterBody && expanded && (
            <div className="whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-xs leading-relaxed text-[var(--ink)]">
              {row.letterBody}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {row.sentToEmployeeAt ? (
            <span className="pill info !text-[0.68rem]">Sent to employee · {ago(row.sentToEmployeeAt)}</span>
          ) : (
            canDecide && <span className="text-[var(--muted)]">Not sent to employee yet</span>
          )}
          {row.employeeAcknowledgedAt && (
            <span className="pill ok !text-[0.68rem]">Employee Acknowledged · {ago(row.employeeAcknowledgedAt)}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canDecide && !row.sentToEmployeeAt && row.status !== "declined" && (
            <button
              type="button"
              className="btn ghost slim"
              disabled={busy}
              onClick={() => void sendToEmployeeNow()}
            >
              <Send size={13} /> Send Letter to Employee
            </button>
          )}
          {isRecipient && !row.employeeAcknowledgedAt && (row.sentToEmployeeAt || row.status === "approved") && (
            <button
              type="button"
              className="btn slim"
              disabled={busy}
              onClick={() => void acknowledgeNow()}
            >
              <Check size={13} /> Acknowledge Promotion Letter
            </button>
          )}
          {canDecide && row.status === "pending" && (
            <>
              <button
                type="button"
                className="btn slim"
                disabled={busy}
                onClick={() => void decide("approved")}
              >
                <Check size={13} /> Approve
              </button>
              <button
                type="button"
                className="btn ghost slim"
                disabled={busy}
                onClick={() => void decide("declined")}
              >
                <X size={13} /> Decline
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
