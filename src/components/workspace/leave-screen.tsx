"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarDays, Clock, Plus } from "lucide-react";
import { addDelegationAction, confirmReturnAction, decideLeaveAction, deleteEntriesAction, deleteEntryAction, nudgeLeaveAction, submitLeaveAction } from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { closingBalance } from "@/lib/leave-engine";
import { getPack } from "@/lib/packs";
import { can } from "@/lib/permissions";
import { activePeopleInScope, fullName, todayIso } from "@/lib/scope";
import { CountUp, Face, LineTabs, PageHead, Panel } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { Stage } from "@/components/workspace/stage";
import { useWorkspace } from "@/components/workspace/state";
import type { LeaveRequest } from "@/lib/types";

const TABS = [
  ["Request", "ui.tab.request"],
  ["Tracker", "ui.tab.tracker"],
  ["Delegations", "ui.tab.delegations"],
  ["Policies", "ui.tab.policies"],
  ["Calendar", "ui.tab.calendar"],
] as const;

function Pizza({ request }: { request: LeaveRequest }) {
  const { data, copy } = useWorkspace();
  const steps = request.steps.filter((step) => step.order < 90);
  if (!steps.length) return <p className="mt-3 text-sm text-[var(--muted)]">{copy("ui.noApprover")}</p>;
  return (
    <ol className="leave-path">
      {steps.map((step, index, all) => {
        const holder = data.people.find((person) => person.id === step.assigneeId);
        const done = step.decision === "approved";
        const declined = step.decision === "declined";
        const current = !step.decision && index === all.findIndex((item) => !item.decision);
        const label = done ? copy("ui.approve") : declined ? copy("ui.decline") : current ? copy("ui.holding") : copy("ui.waitingStep");
        return (
          <motion.li
            key={step.order}
            className="leave-step"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06 }}
          >
            <i style={{ background: done ? "var(--success)" : declined ? "var(--danger)" : current ? "var(--primary)" : "transparent", color: done || declined || current ? "var(--on-primary, #fff)" : "var(--ink)", border: "1px solid var(--line)" }}>{index + 1}</i>
            <span>
              <span className="block text-sm font-semibold">{step.role.replaceAll("_", " ")}</span>
              <span className="block text-xs text-[var(--muted)]">{fullName(holder)} · {label}</span>
              {step.comment && <span className="mt-1 block text-xs">{step.comment}</span>}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

export function LeaveScreen() {
  const { data, setData, user, copy, tx, orgName } = useWorkspace();
  const people = activePeopleInScope(data, user);
  const me = data.people.find((person) => person.id === user.personId);
  const visible = data.requests.filter((request) => people.some((person) => person.id === request.personId) || request.steps.some((step) => step.assigneeId === user.personId));
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [tab, setTab] = useState("Request");
  const [typeKey, setTypeKey] = useState(data.leaveTypes[0]?.key ?? "annual");
  const [selectedDelegations, setSelectedDelegations] = useState<string[]>([]);
  const [selectedLeaves, setSelectedLeaves] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const pack = getPack(data.tenant.packSlug);
  const prompt = pack.handoff[typeKey] ?? pack.handoff.default;
  const asOfToday = todayIso();
  const currentYear = Number(asOfToday.slice(0, 4));
  const addDays = (baseIso: string, delta: number) => {
    const d = new Date(`${baseIso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  };
  const defaultLeaveStart = addDays(asOfToday, 3);
  const defaultLeaveEnd = addDays(asOfToday, 5);
  const defaultDelegationEnd = addDays(asOfToday, 14);
  const [calMonth, setCalMonth] = useState(() => asOfToday.slice(0, 7));

  function shiftMonth(delta: number) {
    const [y, m] = calMonth.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCalMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  const balances = useMemo(() => {
    if (!me) return [];
    return data.leaveTypes.map((type) => {
      const row = data.balances.find((balance) => balance.personId === me.id && balance.typeKey === type.key && balance.year === currentYear);
      const days = closingBalance({ type, hiredOn: me.hiredOn, year: currentYear, asOf: asOfToday, opening: row?.opening ?? 0, carried: row?.carried ?? 0, used: row?.used ?? 0, encashed: row?.encashed ?? 0 });
      return { type, days };
    });
  }, [asOfToday, currentYear, data.balances, data.leaveTypes, me]);

  async function apply(
    pending: Promise<{ ok: boolean; error?: string; snapshot?: typeof data }> | { ok: boolean; error?: string; snapshot?: typeof data },
    okMessage?: string,
  ) {
    try {
      const result = await pending;
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Something blocked that.");
        setSavedMsg("");
      } else {
        setError("");
        setData(result.snapshot);
        if (okMessage) setSavedMsg(okMessage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete leave action.");
      setSavedMsg("");
    }
  }

  function leaveDataset() {
    if (tab === "Delegations") {
      return {
        filename: `${orgName}-leave-delegations`,
        sheetName: "Delegations",
        headers: ["From", "To", "Start", "End", "Scope"],
        rows: data.delegations.map((row) => [
          fullName(data.people.find((p) => p.id === row.fromId)),
          fullName(data.people.find((p) => p.id === row.toId)),
          row.start,
          row.end,
          row.scope,
        ]),
      };
    }
    if (tab === "Policies") {
      return {
        filename: `${orgName}-leave-policies`,
        sheetName: "Leave Policies",
        headers: ["Type", "Paid", "Entitlement (Days)", "Accrual", "Min Notice Days", "Protected"],
        rows: data.leaveTypes.map((type) => [
          type.name,
          type.paid ? "Yes" : "No",
          type.entitlement,
          type.accrual,
          type.minNoticeDays,
          type.protected ? "Yes" : "No",
        ]),
      };
    }
    return {
      filename: `${orgName}-leave-requests`,
      sheetName: "Leave Requests",
      headers: ["Employee", "Type", "Start", "End", "Days", "Status", "Reason"],
      rows: visible.map((req) => [
        fullName(data.people.find((p) => p.id === req.personId)),
        req.typeKey,
        req.start,
        req.end,
        req.days,
        req.status,
        req.reason,
      ]),
    };
  }

  const month = calMonth;
  const [year, monthIndex] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthIndex - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];

  const annual = balances.find((row) => row.type.key === "annual") ?? balances[0];
  const monthLabel = new Date(Date.UTC(year, monthIndex - 1, 1)).toLocaleString("en", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<CalendarDays size={22} />}
        title="Leave"
        subtitle={copy("ui.leaveLead")}
        actions={(
          <>
            <ExportMenu getData={leaveDataset} />
            <button type="button" className="btn" onClick={() => setTab("Request")}><Plus size={15} /> {tx("Request Leave")}</button>
          </>
        )}
      />
      {savedMsg && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2 text-sm text-[var(--success)]">{savedMsg}</p>}
      <div className="grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
        <Panel title={tx("Annual Leave Balance")} icon={<Clock size={15} />}>
          <p className="mt-1 text-4xl font-extrabold tracking-tight">
            {annual ? <><CountUp value={annual.days} /> <span className="text-lg font-semibold text-[var(--muted)]">{copy("ui.days")}</span></> : "—"}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">Available balance as at {asOfToday}</p>
          <button type="button" className="btn mt-4" onClick={() => setTab("Request")}><Plus size={15} /> {tx("Request Leave")}</button>
        </Panel>
        <Panel
          title={monthLabel}
          icon={<CalendarDays size={15} />}
          extra={(
            <span className="inline-flex items-center gap-1">
              <button type="button" className="btn ghost slim !px-2" aria-label="Previous month" onClick={() => shiftMonth(-1)}>←</button>
              <button type="button" className="btn ghost slim !px-2" aria-label="Next month" onClick={() => shiftMonth(1)}>→</button>
            </span>
          )}
        >
          <div className="mini-cal">
            {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => <b key={label + index} className="dow">{label}</b>)}
            {cells.map((day, index) => {
              const iso = day ? `${month}-${String(day).padStart(2, "0")}` : "";
              const hits = day ? visible.filter((request) => request.start <= iso && request.end >= iso && !["declined", "cancelled"].includes(request.status)) : [];
              const holiday = data.holidays.some((item) => item.date === iso);
              return <span key={iso || `pad-${index}`} className={hits.length || holiday ? "hit" : ""}>{day ?? ""}</span>;
            })}
          </div>
        </Panel>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {balances.slice(0, 4).map((row, index) => (
          <motion.article key={row.type.key} className="leave-orb" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }}>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{row.type.name}</p>
            <strong><CountUp value={row.days} /></strong>
            <p className="mt-1.5 text-xs text-[var(--muted)]">{copy("ui.days")} remaining</p>
          </motion.article>
        ))}
      </div>
      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={TABS.map(([id, key]) => ({ id, label: copy(key) }))}
      />
      <Stage tab={tab}>
        {tab === "Request" && !me && (
          <section className="form-card p-5 text-sm text-[var(--muted)]">
            Your account is not linked to an employee directory profile yet, so you cannot submit personal leave requests. You can still review and manage team leave in the Tracker tab.
          </section>
        )}
        {tab === "Request" && me && (
          <form className="form-card grid gap-3 p-5 md:grid-cols-2" onSubmit={async (event) => {
            event.preventDefault();
            const formEl = event.currentTarget;
            const form = new FormData(formEl);
            const result = await submitLeaveAction({
              typeKey: String(form.get("typeKey")),
              start: String(form.get("start")),
              end: String(form.get("end")),
              halfDay: form.get("halfDay") === "on",
              reason: String(form.get("reason")),
              handoff: String(form.get("handoff")),
              relieverId: String(form.get("relieverId") || "") || undefined,
              attachmentName: String(form.get("attachmentName") || "") || undefined,
            });
            await apply(result, "Leave request submitted.");
            if (result.ok) {
              formEl.reset();
              setTab("Tracker");
            }
          }}>
            <label className="field-label">{copy("ui.type")}
              <select name="typeKey" className="field" value={typeKey} onChange={(event) => setTypeKey(event.target.value)}>
                {balances.map((row) => <option key={row.type.key} value={row.type.key}>{row.type.name} · {row.days}</option>)}
              </select>
            </label>
            <label className="field-label">{copy("ui.coverOptional")}
              <select name="relieverId" className="field" defaultValue="">
                <option value="">{copy("ui.optional")}</option>
                {data.people.filter((person) => person.id !== me.id && person.status !== "separated").map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}
              </select>
            </label>
            <label className="field-label">{copy("ui.start")}<input className="field" type="date" name="start" required defaultValue={defaultLeaveStart} /></label>
            <label className="field-label">{copy("ui.end")}<input className="field" type="date" name="end" required defaultValue={defaultLeaveEnd} /></label>
            <label className="field-label md:col-span-2">{copy("ui.reason")}<textarea className="field" name="reason" required minLength={3} /></label>
            <label className="field-label md:col-span-2">{prompt}<textarea className="field" name="handoff" /></label>
            <label className="field-label">{copy("ui.optional")}<input className="field" name="attachmentName" placeholder="clinic-note.pdf" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="halfDay" /> {copy("ui.halfDay")}</label>
            <button className="btn md:col-span-2">{copy("ui.submitLeave")}</button>
          </form>
        )}
        {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}
        {tab === "Delegations" && (
          <section className="form-card p-5">
            <h2 className="font-semibold">{copy("ui.delegateTitle")}</h2>
            {(() => {
              const deletable = data.delegations.filter((row) => row.fromId === user.personId || user.role === "hr" || user.role === "institution_admin");
              const valid = selectedDelegations.filter((id) => deletable.some((r) => r.id === id));
              return deletable.length > 0 ? (
                <div className="mt-3">
                  <BulkActionBar
                    selectedCount={valid.length}
                    totalCount={deletable.length}
                    allSelected={valid.length === deletable.length}
                    onToggleAll={() => setSelectedDelegations(valid.length === deletable.length ? [] : deletable.map((r) => r.id))}
                    onClear={() => setSelectedDelegations([])}
                    deleting={deletingBulk}
                    onDelete={async () => {
                      if (!(await confirmDialog(`Delete ${valid.length} delegation(s)?`))) return;
                      setDeletingBulk(true);
                      await apply(await deleteEntriesAction("delegation", valid));
                      setDeletingBulk(false);
                      setSelectedDelegations([]);
                    }}
                  />
                </div>
              ) : null;
            })()}
            <ul className="mt-3 space-y-2 text-sm">
              {data.delegations.map((row) => {
                const canDel = row.fromId === user.personId || user.role === "hr" || user.role === "institution_admin";
                return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    {canDel && (
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-[var(--primary)]"
                        checked={selectedDelegations.includes(row.id)}
                        onChange={() => setSelectedDelegations((prev) => prev.includes(row.id) ? prev.filter((id) => id !== row.id) : [...prev, row.id])}
                        aria-label="Select delegation"
                      />
                    )}
                    <span>{fullName(data.people.find((person) => person.id === row.fromId))} → {fullName(data.people.find((person) => person.id === row.toId))} · {row.start} – {row.end}. {row.scope}</span>
                  </span>
                  {canDel && (
                    <button type="button" className="btn ghost slim" onClick={() => deleteEntryAction("delegation", row.id).then(apply)}>{copy("ui.delete")}</button>
                  )}
                </li>
                );
              })}
            </ul>
            {user.personId && can(user.role, "leave.approve") && (
              <form className="mt-4 grid gap-2 md:grid-cols-2" onSubmit={async (event) => {
                event.preventDefault();
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                const res = await addDelegationAction(String(form.get("toId")), String(form.get("start")), String(form.get("end")), String(form.get("scope")));
                await apply(res, "Delegation saved.");
                if (res.ok) formEl.reset();
              }}>
                <select name="toId" className="field" required>{data.people.filter((person) => person.id !== user.personId && person.status !== "separated").map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}</select>
                <input name="scope" className="field" placeholder={copy("ui.delegateTitle")} required />
                <input name="start" type="date" className="field" required defaultValue={asOfToday} />
                <input name="end" type="date" className="field" required defaultValue={defaultDelegationEnd} />
                <button className="btn md:col-span-2">{copy("ui.delegate")}</button>
              </form>
            )}
          </section>
        )}
        {tab === "Policies" && (
          <div className="grid gap-3 md:grid-cols-2">
            {data.leaveTypes.map((type, index) => (
              <motion.article key={type.key} className="glass p-4 text-sm" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
                <h2 className="font-semibold">{type.name}</h2>
                <p className="mt-1 text-[var(--muted)]">{type.entitlement} {copy("ui.days")} · {type.accrual} · {type.minNoticeDays}</p>
                <p className="mt-2">{type.protected ? copy("ui.clockPaused") : type.name}</p>
              </motion.article>
            ))}
          </div>
        )}
        {tab === "Calendar" && (
          <section className="glass p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{monthLabel}</h2>
              <div className="flex items-center gap-1.5">
                <button type="button" className="btn ghost slim" onClick={() => shiftMonth(-1)}>← Previous</button>
                <button type="button" className="btn ghost slim" onClick={() => setCalMonth(asOfToday.slice(0, 7))}>Today</button>
                <button type="button" className="btn ghost slim" onClick={() => shiftMonth(1)}>Next →</button>
              </div>
            </div>
            <div className="month-grid mt-4">
              {cells.map((day, index) => {
                const iso = day ? `${month}-${String(day).padStart(2, "0")}` : "";
                const hits = day ? visible.filter((request) => request.start <= iso && request.end >= iso && !["declined", "cancelled"].includes(request.status)) : [];
                return (
                  <div key={iso || `pad-${index}`} className={hits.length ? "month-cell on" : "month-cell"}>
                    {day && <span>{day}</span>}
                    {hits.slice(0, 2).map((request) => <b key={request.id}>{fullName(data.people.find((person) => person.id === request.personId)).split(" ")[0]}</b>)}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-[var(--muted)]">{data.holidays.map((holiday) => `${holiday.name} ${holiday.date}`).join(" · ")}</p>
          </section>
        )}
        {tab === "Tracker" && (
          <div className="space-y-4">
            {(() => {
              const withdrawable = visible.filter((request) => (request.personId === user.personId && !["completed", "in_progress", "cancelled"].includes(request.status)) || ((user.role === "hr" || user.role === "institution_admin") && request.status !== "cancelled"));
              const valid = selectedLeaves.filter((id) => withdrawable.some((r) => r.id === id));
              return withdrawable.length > 0 ? (
                <BulkActionBar
                  selectedCount={valid.length}
                  totalCount={withdrawable.length}
                  allSelected={valid.length === withdrawable.length}
                  onToggleAll={() => setSelectedLeaves(valid.length === withdrawable.length ? [] : withdrawable.map((r) => r.id))}
                  onClear={() => setSelectedLeaves([])}
                  deleting={deletingBulk}
                  deleteLabel="Withdraw selected"
                  onDelete={async () => {
                    if (!(await confirmDialog(`Withdraw ${valid.length} leave request(s)?`))) return;
                    setDeletingBulk(true);
                    await apply(await deleteEntriesAction("leave", valid));
                    setDeletingBulk(false);
                    setSelectedLeaves([]);
                  }}
                />
              ) : null;
            })()}
            {visible.length === 0 && <p className="text-sm text-[var(--muted)]">{copy("ui.noRequests")}</p>}
            {visible.map((request, index) => {
              const owner = data.people.find((person) => person.id === request.personId);
              const step = request.steps.find((item) => !item.decision && item.order < 90);
              const mine =
                can(user.role, "leave.approve") &&
                Boolean(
                  step?.assigneeId === user.personId ||
                    (user.role === "hr" && (step?.role === "hr" || step?.role === "regional_hr")) ||
                    (user.role === "institution_admin" && step?.role === "executive"),
                );
              const canConfirmReturn =
                request.personId === user.personId ||
                owner?.supervisorId === user.personId ||
                can(user.role, "leave.admin");
              const ownerCanWithdraw = (request.personId === user.personId && !["completed", "in_progress", "cancelled"].includes(request.status)) || ((user.role === "hr" || user.role === "institution_admin") && request.status !== "cancelled");
              return (
                <motion.article key={request.id} className="glass p-4 sm:p-5" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 6) * 0.04 }}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="inline-flex items-center gap-2.5 font-semibold">
                      {ownerCanWithdraw && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded accent-[var(--primary)]"
                          checked={selectedLeaves.includes(request.id)}
                          onChange={() => setSelectedLeaves((prev) => prev.includes(request.id) ? prev.filter((id) => id !== request.id) : [...prev, request.id])}
                          aria-label="Select leave request"
                        />
                      )}
                      <Face name={fullName(owner)} src={owner?.avatarDataUrl} size={32} />
                      <span>{fullName(owner)} · <span className="capitalize">{request.typeKey}</span> · {request.days} {copy("ui.days")}</span>
                    </h2>
                    <span className="chip text-xs">{request.status.replaceAll("_", " ")}{request.pauseKpi ? ` · ${copy("ui.clockPaused")}` : ""}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--muted)]">{request.start} → {request.end}. {request.reason}</p>
                  <Pizza request={request} />
                  <div className="mt-4 flex flex-wrap gap-2">
                    {mine && step && (
                      <>
                        <button className="btn" onClick={() => decideLeaveAction(request.id, "approved", "Approved.").then(apply)}>{copy("ui.approve")}</button>
                        <button className="btn ghost" onClick={() => {
                          const comment = window.prompt(copy("ui.reason")) ?? "";
                          if (comment) decideLeaveAction(request.id, "declined", comment).then(apply);
                        }}>{copy("ui.decline")}</button>
                      </>
                    )}
                    {request.personId === user.personId && step && <button className="btn ghost" onClick={() => nudgeLeaveAction(request.id).then(apply)}>{copy("ui.nudge")}</button>}
                    {["approved", "in_progress"].includes(request.status) && canConfirmReturn && <button className="btn ghost" onClick={() => confirmReturnAction(request.id).then(apply)}>{copy("ui.confirmReturn")}</button>}
                    {ownerCanWithdraw && <button className="btn ghost" onClick={() => deleteEntryAction("leave", request.id).then(apply)}>{copy("ui.withdraw")}</button>}
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </Stage>
    </div>
  );
}
