"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCheck,
  Clock,
  Headphones,
  LifeBuoy,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { Face, KpiCardGrid, Modal, PageHead, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";
import {
  createSupportTicketAction,
  markSupportTicketReadAction,
  platformDeleteTicketsAction,
  platformTicketAction,
  replySupportTicketAction,
  syncWorkspaceSnapshotAction,
} from "@/lib/suite-actions";
import type { SupportMessage, SupportTicket } from "@/lib/types";

const CATEGORIES = ["Technical", "Account & Access", "Billing & Subscription", "Onboarding", "General"] as const;
const PRIORITIES = [
  { id: "low", label: "Low" },
  { id: "normal", label: "Normal" },
  { id: "high", label: "High" },
  { id: "urgent", label: "Urgent" },
] as const;

const ADMIN_QUICK_REPLIES = [
  "Hi! Thanks for reaching out — I'm looking into this right now.",
  "Could you share a few more details or the steps you took?",
  "We've resolved this on our end. Please check and let us know if everything looks good.",
];

const USER_QUICK_PROMPTS = [
  "Could you please check the status of this request?",
  "Thanks, that worked!",
  "I'm still seeing the issue — here are more details:",
];

function normalizedMessages(ticket: SupportTicket): SupportMessage[] {
  if (ticket.messages && ticket.messages.length > 0) return ticket.messages;
  if (!ticket.body) return [];
  return [
    {
      id: `init-${ticket.id}`,
      senderId: ticket.createdByUserId ?? "org",
      senderName: ticket.createdByName ?? "Organisation",
      senderRole: "user",
      body: ticket.body,
      at: ticket.at,
      read: true,
    },
  ];
}

function statusPillTone(status: SupportTicket["status"]) {
  if (status === "closed") return "green";
  if (status === "waiting") return "amber";
  return "blue";
}

function statusLabel(status: SupportTicket["status"]) {
  if (status === "closed") return "Resolved";
  if (status === "waiting") return "Waiting";
  return "Open";
}

function priorityTone(priority?: SupportTicket["priority"]) {
  if (priority === "urgent") return "red";
  if (priority === "high") return "amber";
  if (priority === "low") return "slate";
  return "purple";
}

function formatChatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function SupportDesk({ mode }: { mode: "user" | "platform" }) {
  const { data, setData, user, orgName } = useWorkspace();
  const isPlatform = mode === "platform";
  const myRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;

  const account = data.users.find((u) => u.id === user.id);
  const canSupport = !isPlatform || account?.platformRole === "super_admin" || account?.platformRole === "support";

  const [activeId, setActiveId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "waiting" | "closed">("all");
  const [query, setQuery] = useState("");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const tickets = useMemo(() => {
    const base = isPlatform
      ? data.tickets
      : data.tickets.filter((t) => t.orgId === primaryOrgId || t.createdByUserId === user.id);
    return [...base].sort((a, b) => (b.updatedAt ?? b.at).localeCompare(a.updatedAt ?? a.at));
  }, [data.tickets, isPlatform, primaryOrgId, user.id]);

  // Pick ticket from URL query (?ticket=...) or default to first conversation
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("ticket");
    if (param && tickets.some((t) => t.id === param)) {
      setActiveId(param);
      return;
    }
    if (!activeId && tickets.length > 0) {
      setActiveId(tickets[0].id);
    } else if (activeId && !tickets.some((t) => t.id === activeId)) {
      setActiveId(tickets[0]?.id ?? null);
    }
  }, [activeId, tickets]);

  // Live poll every 4 seconds for real-time two-way texting
  useEffect(() => {
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      void syncWorkspaceSnapshotAction()
        .then((res) => {
          if (res.ok && res.snapshot) setData(res.snapshot);
        })
        .catch(() => undefined);
    };
    const id = window.setInterval(poll, 4000);
    return () => window.clearInterval(id);
  }, [setData]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === activeId) ?? null,
    [activeId, tickets],
  );

  const activeMessages = useMemo(
    () => (activeTicket ? normalizedMessages(activeTicket) : []),
    [activeTicket],
  );

  // Mark incoming messages read when viewing a conversation
  useEffect(() => {
    if (!activeTicket) return;
    const hasUnread = activeMessages.some((m) => m.senderRole !== myRole && !m.read);
    if (!hasUnread) return;
    void markSupportTicketReadAction(activeTicket.id).then((res) => {
      if (res.ok && res.snapshot) setData(res.snapshot);
    });
  }, [activeMessages, activeTicket, myRole, setData]);

  // Auto-scroll chat to newest message
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeMessages.length, activeId]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      const org = data.platformOrgs.find((o) => o.id === t.orgId)?.name ?? orgName;
      return [t.subject, t.body, t.category ?? "", t.createdByName ?? "", org]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data.platformOrgs, orgName, query, statusFilter, tickets]);

  const validSelected = selectedIds.filter((id) => tickets.some((t) => t.id === id));

  const openCount = tickets.filter((t) => t.status === "open").length;
  const waitingCount = tickets.filter((t) => t.status === "waiting").length;
  const closedCount = tickets.filter((t) => t.status === "closed").length;

  async function handleSendReply(event?: React.FormEvent) {
    event?.preventDefault();
    if (!activeTicket || !replyText.trim() || sending) return;
    setSending(true);
    setError("");
    setFeedback("");
    const result = await replySupportTicketAction({ ticketId: activeTicket.id, body: replyText });
    setSending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not send reply.");
      return;
    }
    setData(result.snapshot);
    setReplyText("");
  }

  async function handleCreateTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setCreating(true);
    setError("");
    setFeedback("");
    const result = await createSupportTicketAction({
      subject: String(form.get("subject") ?? ""),
      category: String(form.get("category") ?? "General"),
      priority: String(form.get("priority") ?? "normal") as "low" | "normal" | "high" | "urgent",
      body: String(form.get("body") ?? ""),
    });
    setCreating(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create support request.");
      return;
    }
    setData(result.snapshot);
    if (result.ticketId) {
      setActiveId(result.ticketId);
    }
    formEl.reset();
    setNewOpen(false);
    setFeedback("Support request sent. Platform Support has been notified.");
  }

  async function handleStatusChange(ticketId: string, status: SupportTicket["status"]) {
    setError("");
    const res = await platformTicketAction(ticketId, status);
    if (!res.ok) {
      setError(res.error ?? "Could not update status.");
      return;
    }
    setData(res.snapshot);
  }

  async function handleDeleteTickets(ids: string[]) {
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} support conversation${ids.length === 1 ? "" : "s"}?`)) return;
    setDeleting(true);
    const res = await platformDeleteTicketsAction(ids);
    setDeleting(false);
    if (!res.ok) {
      setError(res.error ?? "Could not delete.");
      return;
    }
    setData(res.snapshot);
    setSelectedIds([]);
  }

  const activeOrg = activeTicket
    ? data.platformOrgs.find((o) => o.id === activeTicket.orgId)
    : undefined;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Headphones size={24} />}
        title={isPlatform ? "Support Center" : "Support"}
        subtitle={
          isPlatform
            ? "Receive live support notifications from organisations and chat directly to resolve requests."
            : "Message the Aegis Platform Support team directly and follow every reply in real time."
        }
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {!isPlatform && (
              <button type="button" className="btn slim !rounded-xl !px-4 !py-2.5" onClick={() => setNewOpen(true)}>
                <MessageSquarePlus size={15} /> New Support Request
              </button>
            )}
            <ExportMenu
              getData={() => ({
                filename: isPlatform ? "platform-support-conversations" : `${orgName}-support-requests`,
                sheetName: "Support",
                headers: ["Case ID", "Organisation", "Subject", "Category", "Priority", "Status", "Messages", "Updated"],
                rows: tickets.map((t) => [
                  t.id,
                  data.platformOrgs.find((o) => o.id === t.orgId)?.name ?? orgName,
                  t.subject,
                  t.category ?? "General",
                  t.priority ?? "normal",
                  t.status,
                  normalizedMessages(t).length,
                  t.updatedAt ?? t.at,
                ]),
              })}
            />
          </div>
        )}
      />

      {error && (
        <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      {feedback && (
        <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2.5 text-sm font-medium text-[var(--success)]" role="status">
          {feedback}
        </p>
      )}

      <KpiCardGrid
        variant="audit"
        items={[
          {
            label: "Total Conversations",
            value: tickets.length.toLocaleString(),
            icon: <LifeBuoy size={20} />,
            tone: "blue",
          },
          {
            label: "Open",
            value: openCount.toLocaleString(),
            icon: <Headphones size={20} />,
            tone: "purple",
            trend: openCount > 0 ? "Needs reply" : "All clear",
            trendTone: openCount > 0 ? "down" : "up",
          },
          {
            label: "Waiting",
            value: waitingCount.toLocaleString(),
            icon: <Clock size={20} />,
            tone: "amber",
          },
          {
            label: "Resolved",
            value: closedCount.toLocaleString(),
            icon: <CheckCheck size={20} />,
            tone: "green",
          },
        ]}
      />

      {isPlatform && canSupport && validSelected.length > 0 && (
        <BulkActionBar
          selectedCount={validSelected.length}
          totalCount={tickets.length}
          allSelected={validSelected.length === tickets.length}
          onToggleAll={() => setSelectedIds(validSelected.length === tickets.length ? [] : tickets.map((t) => t.id))}
          onClear={() => setSelectedIds([])}
          deleting={deleting}
          onDelete={() => void handleDeleteTickets(validSelected)}
        />
      )}

      <section className="aegis-support-desk">
        {/* Left pane: Conversation list */}
        <aside className="aegis-support-list">
          <div className="border-b border-[var(--line)] p-3.5">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                className="field !rounded-xl !py-2 !pl-9 !text-xs"
                placeholder={isPlatform ? "Search organisation, subject, sender…" : "Search your support requests…"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search support conversations"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(["all", "open", "waiting", "closed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    statusFilter === st
                      ? "bg-[var(--primary)] text-white shadow-sm"
                      : "bg-[color-mix(in_oklab,var(--bg)_70%,var(--surface))] text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {st === "all" ? "All" : statusLabel(st)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 divide-y divide-[var(--line)] overflow-auto">
            {filteredTickets.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-14 text-center">
                <span className="aegis-kpi-circle tone-blue"><Headphones size={20} /></span>
                <p className="text-sm font-semibold text-[var(--ink)]">
                  {tickets.length === 0 ? "No support conversations yet" : "No matching conversations"}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {isPlatform
                    ? "Incoming requests from workspace users will appear here with instant notifications."
                    : "Click New Support Request to chat directly with Aegis Platform Support."}
                </p>
                {!isPlatform && (
                  <button type="button" className="btn slim mt-2 !rounded-xl" onClick={() => setNewOpen(true)}>
                    <MessageSquarePlus size={14} /> Start a conversation
                  </button>
                )}
              </div>
            ) : (
              filteredTickets.map((ticket) => {
                const msgs = normalizedMessages(ticket);
                const last = msgs[msgs.length - 1];
                const unreadCount = msgs.filter((m) => m.senderRole !== myRole && !m.read).length;
                const org = data.platformOrgs.find((o) => o.id === ticket.orgId);
                const isActive = ticket.id === activeId;
                return (
                  <div
                    key={ticket.id}
                    className={`flex items-start gap-2.5 p-3.5 transition cursor-pointer ${
                      isActive
                        ? "bg-[color-mix(in_oklab,var(--primary)_9%,var(--surface))] shadow-[inset_3px_0_0_var(--primary)]"
                        : "hover:bg-[color-mix(in_oklab,var(--primary)_4%,transparent)]"
                    }`}
                    onClick={() => setActiveId(ticket.id)}
                  >
                    {isPlatform && canSupport && (
                      <input
                        type="checkbox"
                        className="mt-1.5 h-3.5 w-3.5 shrink-0 rounded accent-[var(--primary)]"
                        checked={validSelected.includes(ticket.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(ticket.id) ? prev.filter((id) => id !== ticket.id) : [...prev, ticket.id],
                          )
                        }
                        aria-label={`Select ${ticket.subject}`}
                      />
                    )}
                    <Face
                      name={isPlatform ? (org?.name ?? ticket.createdByName ?? "Org") : "Aegis Support"}
                      mark={isPlatform ? "place" : "person"}
                      size={36}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-[var(--ink)]">{ticket.subject}</p>
                        <span className="shrink-0 text-[0.68rem] text-[var(--muted)]" suppressHydrationWarning>
                          {ago(ticket.updatedAt ?? ticket.at)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                        {isPlatform
                          ? `${org?.name ?? "Workspace"}${ticket.createdByName ? ` · ${ticket.createdByName}` : ""}`
                          : `${ticket.category ?? "Support"} · ${msgs.length} message${msgs.length === 1 ? "" : "s"}`}
                      </p>
                      {last && (
                        <p className="mt-1 line-clamp-1 text-xs text-[var(--muted)]">
                          <span className="font-semibold text-[var(--ink)]">{last.senderName}: </span>
                          {last.body}
                        </p>
                      )}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className={`aegis-pill !px-2 !py-0.5 !text-[0.68rem] ${statusPillTone(ticket.status)}`}>
                            {statusLabel(ticket.status)}
                          </span>
                          {ticket.priority && ticket.priority !== "normal" && (
                            <span className={`aegis-pill !px-2 !py-0.5 !text-[0.68rem] capitalize ${priorityTone(ticket.priority)}`}>
                              {ticket.priority}
                            </span>
                          )}
                        </div>
                        {unreadCount > 0 && (
                          <span className="badge">{unreadCount}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right pane: Live two-way chat */}
        <section className="aegis-support-chat">
          {!activeTicket ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="aegis-kpi-circle tone-blue h-14 w-14"><LifeBuoy size={26} /></span>
              <h2 className="text-base font-bold text-[var(--ink)]">
                {isPlatform ? "Select a support conversation" : "Need help from Platform Support?"}
              </h2>
              <p className="max-w-sm text-sm text-[var(--muted)]">
                {isPlatform
                  ? "Pick a conversation on the left to chat directly with the user and resolve their request."
                  : "Open a new support request to start a real-time chat with the Aegis Platform Administrator."}
              </p>
              {!isPlatform && (
                <button type="button" className="btn slim mt-1 !rounded-xl !px-4 !py-2.5" onClick={() => setNewOpen(true)}>
                  <MessageSquarePlus size={15} /> New Support Request
                </button>
              )}
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,var(--surface))] px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-[var(--ink)]">{activeTicket.subject}</h2>
                    <span className={`aegis-pill ${statusPillTone(activeTicket.status)}`}>
                      {statusLabel(activeTicket.status)}
                    </span>
                    {activeTicket.category && (
                      <span className="aegis-pill slate">{activeTicket.category}</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {isPlatform ? (
                      <>
                        <b className="text-[var(--ink)]">{activeOrg?.name ?? "Workspace"}</b>
                        {activeTicket.createdByName ? ` · Requested by ${activeTicket.createdByName}` : ""}
                        {activeOrg?.plan ? ` · ${activeOrg.plan.toUpperCase()} plan` : ""}
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" /> Connected to Aegis Platform Support
                        </span>
                        {" · Opened "}
                        {formatChatTime(activeTicket.at)}
                      </>
                    )}
                  </p>
                </div>

                {isPlatform && canSupport && (
                  <div className="flex items-center gap-2">
                    <select
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]"
                      aria-label="Conversation status"
                      value={activeTicket.status}
                      onChange={(e) => void handleStatusChange(activeTicket.id, e.target.value as SupportTicket["status"])}
                    >
                      <option value="open">Open</option>
                      <option value="waiting">Waiting on Customer</option>
                      <option value="closed">Resolved</option>
                    </select>
                    <button
                      type="button"
                      className="icon-btn grid"
                      aria-label="Delete conversation"
                      title="Delete conversation"
                      onClick={() => void handleDeleteTickets([activeTicket.id])}
                    >
                      <Trash2 size={14} className="text-[var(--danger)]" />
                    </button>
                  </div>
                )}
              </header>

              <div className="flex-1 space-y-3 overflow-auto p-5" style={{ maxHeight: "26rem" }}>
                <AnimatePresence initial={false}>
                  {activeMessages.map((msg) => {
                    const isMine = msg.senderRole === myRole;
                    const isAdminSender = msg.senderRole === "platform_admin";
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.22 }}
                        className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                      >
                        <div className="mb-1 flex items-center gap-1.5 px-1 text-[0.7rem] text-[var(--muted)]">
                          {isAdminSender && <ShieldCheck size={12} className="text-[var(--primary)]" />}
                          <span className="font-semibold text-[var(--ink)]">
                            {isMine ? "You" : msg.senderName}
                          </span>
                          {isAdminSender && !isMine && (
                            <span className="rounded bg-[var(--primary)]/10 px-1.5 py-0.5 text-[0.62rem] font-bold text-[var(--primary)]">
                              Platform Admin
                            </span>
                          )}
                          <span>· {formatChatTime(msg.at)}</span>
                          {isMine && (
                            <CheckCheck size={12} className={msg.read ? "text-[var(--primary)]" : "text-[var(--muted)]"} />
                          )}
                        </div>
                        <div className={`aegis-chat-bubble ${isMine ? "mine" : "theirs"}`}>
                          {msg.body}
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
                <div ref={threadEndRef} />
              </div>

              {/* Quick reply chips + Message composer */}
              {canSupport && (
                <div className="border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_35%,var(--surface))] p-3.5">
                  <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                    <Sparkles size={12} className="text-[var(--primary)]" />
                    {(isPlatform ? ADMIN_QUICK_REPLIES : USER_QUICK_PROMPTS).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.7rem] font-medium text-[var(--muted)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                        onClick={() => setReplyText(preset)}
                      >
                        {preset.length > 48 ? `${preset.slice(0, 48)}…` : preset}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSendReply} className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      className="field flex-1 !rounded-xl !py-2.5 !text-sm"
                      placeholder={
                        isPlatform
                          ? `Reply to ${activeTicket.createdByName || activeOrg?.name || "user"}… (Press Enter to send)`
                          : "Type your message to Platform Support… (Press Enter to send)"
                      }
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendReply();
                        }
                      }}
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className="btn !rounded-xl !px-4 !py-3"
                    >
                      <Send size={15} />
                      <span>{sending ? "Sending…" : "Send"}</span>
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </section>
      </section>

      {newOpen && !isPlatform && (
        <Modal title="New Support Request" onClose={() => setNewOpen(false)}>
          <form onSubmit={handleCreateTicket} className="space-y-4">
            <p className="text-sm text-[var(--muted)]">
              Send a message to the Aegis Platform Administrator. They receive an instant notification and can reply right inside this chat thread.
            </p>
            <label className="field-label">
              Subject
              <input
                className="field"
                name="subject"
                required
                minLength={3}
                maxLength={120}
                placeholder="e.g., Need help configuring approval workflow"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field-label">
                Category
                <select className="field" name="category" defaultValue="Technical">
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Priority
                <select className="field" name="priority" defaultValue="normal">
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field-label">
              Message
              <textarea
                className="field min-h-28"
                name="body"
                required
                minLength={3}
                maxLength={2000}
                placeholder="Describe what you need help with…"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn ghost slim !rounded-xl" onClick={() => setNewOpen(false)}>
                <X size={14} /> Cancel
              </button>
              <button type="submit" disabled={creating} className="btn slim !rounded-xl !px-5">
                <Send size={14} /> {creating ? "Sending…" : "Send to Platform Support"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
