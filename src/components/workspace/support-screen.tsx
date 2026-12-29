"use client";

import { useRouter } from "next/navigation";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Headphones,
  KeyRound,
  LifeBuoy,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Phone,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  StickyNote,
  Trash2,
  Unlock,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { Face, KpiCardGrid, Modal, PageHead, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { useWorkspace } from "@/components/workspace/state";
import {
  createSupportTicketAction,
  enterSupportAccessAction,
  markSupportTicketReadAction,
  platformDeleteTicketsAction,
  platformSupportAccountToolAction,
  platformSupportAddNoteAction,
  platformSupportUpdateMetaAction,
  platformTicketAction,
  replySupportTicketAction,
  requestSupportAccessAction,
  respondSupportAccessAction,
  revokeSupportAccessAction,
  syncWorkspaceSnapshotAction,
} from "@/lib/suite-actions";
import { hasPlatformPermission, resolvePlatformConfig } from "@/lib/suite";
import { DEFAULT_PUBLIC_CONTACT } from "@/lib/social";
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
  const router = useRouter();
  const { data, setData, user, orgName } = useWorkspace();
  const isPlatform = mode === "platform";
  const myRole: "user" | "platform_admin" = isPlatform ? "platform_admin" : "user";
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;

  const account = data.users.find((u) => u.id === user.id);
  const canSupport = !isPlatform || hasPlatformPermission(account, "platform.support.chat");
  const canAssist = isPlatform && hasPlatformPermission(account, "platform.support.assist");
  const cfg = resolvePlatformConfig(data.platformConfig);
  const assistEnabledGlobally = cfg.allowSupportImpersonation && cfg.features.supportAssistedAccess;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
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
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [accessReason, setAccessReason] = useState("");
  const [accessDuration, setAccessDuration] = useState(30);
  const [accessTargetUserId, setAccessTargetUserId] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [issuedTempPass, setIssuedTempPass] = useState<{ userName: string; password: string } | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const chatPaneRef = useRef<HTMLElement>(null);
  const consumedUrlTicketRef = useRef(false);

  const tickets = useMemo(() => {
    const base = isPlatform
      ? data.tickets
      : data.tickets.filter((t) => t.orgId === primaryOrgId || t.createdByUserId === user.id);
    return [...base].sort((a, b) => (b.updatedAt ?? b.at).localeCompare(a.updatedAt ?? a.at));
  }, [data.tickets, isPlatform, primaryOrgId, user.id]);

  // Consume ?ticket=... ONCE on initial load (never hijack user's manual selection on re-renders/polls)
  useEffect(() => {
    if (!consumedUrlTicketRef.current) {
      const param = new URLSearchParams(window.location.search).get("ticket");
      if (param && tickets.some((t) => t.id === param)) {
        consumedUrlTicketRef.current = true;
        setActiveId(param);
        setMobileShowChat(true);
        return;
      }
      if (tickets.length > 0) {
        consumedUrlTicketRef.current = true;
      }
    }
    if (!activeId && tickets.length > 0) {
      setActiveId(tickets[0].id);
    } else if (activeId && !tickets.some((t) => t.id === activeId)) {
      setActiveId(tickets[0]?.id ?? null);
    }
  }, [activeId, tickets]);

  // Live poll every 15 seconds with in-flight guard to avoid overlapping DB reads
  useEffect(() => {
    let inFlight = false;
    const poll = () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      void syncWorkspaceSnapshotAction()
        .then((res) => {
          if (res.ok && "impersonationEnded" in res && res.impersonationEnded) {
            router.push(res.redirectTo || "/app/platform/support");
            router.refresh();
            return;
          }
          if (res.ok && res.snapshot) setData(res.snapshot);
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    const id = window.setInterval(poll, 15_000);
    return () => window.clearInterval(id);
  }, [router, setData]);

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
      setMobileShowChat(true);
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
    if (!(await confirmDialog(`Delete ${ids.length} support conversation${ids.length === 1 ? "" : "s"}?`))) return;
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

  const workspaceUsers = useMemo(
    () => data.users.filter((u) => !u.platformRole),
    [data.users],
  );

  const ticketUser = useMemo(() => {
    if (!activeTicket || activeTicket.orgId === "public-visitor") return undefined;
    if (activeTicket.createdByUserId) {
      return workspaceUsers.find((u) => u.id === activeTicket.createdByUserId);
    }
    return workspaceUsers.find((u) => u.role === "institution_admin" && !u.blocked) ?? workspaceUsers[0];
  }, [activeTicket, workspaceUsers]);

  const accessReq = activeTicket?.accessRequest;
  const accessExpired = Boolean(
    accessReq?.expiresAt && new Date(accessReq.expiresAt).getTime() <= Date.now(),
  );
  const accessReadyToEnter = Boolean(
    accessReq && (accessReq.status === "approved" || accessReq.status === "active") && !accessExpired,
  );
  const accessPending = accessReq?.status === "pending";

  async function handleRequestAccess(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTicket || accessBusy) return;
    setAccessBusy(true);
    setError("");
    setFeedback("");
    const res = await requestSupportAccessAction({
      ticketId: activeTicket.id,
      targetUserId: accessTargetUserId || ticketUser?.id,
      reason: accessReason,
      durationMinutes: accessDuration,
    });
    setAccessBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Could not send access request.");
      return;
    }
    setData(res.snapshot);
    setAccessReason("");
    setAccessModalOpen(false);
    setFeedback("Permission request sent to the user. Once they approve, you can log in directly to their account.");
  }

  async function handleRespondAccess(decision: "approved" | "declined") {
    if (!activeTicket || accessBusy) return;
    setAccessBusy(true);
    setError("");
    setFeedback("");
    const res = await respondSupportAccessAction({ ticketId: activeTicket.id, decision });
    setAccessBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Could not record decision.");
      return;
    }
    setData(res.snapshot);
    setFeedback(
      decision === "approved"
        ? "Access approved. Platform Support has been notified and can now enter your account to help. You can revoke access anytime."
        : "Assisted access request declined.",
    );
  }

  async function handleRevokeAccess() {
    if (!activeTicket || accessBusy) return;
    setAccessBusy(true);
    setError("");
    const res = await revokeSupportAccessAction(activeTicket.id);
    setAccessBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Could not revoke access.");
      return;
    }
    setData(res.snapshot);
    setFeedback("Assisted support access has been revoked.");
  }

  async function handleEnterAccount() {
    if (!activeTicket || accessBusy) return;
    setAccessBusy(true);
    setError("");
    const res = await enterSupportAccessAction(activeTicket.id);
    setAccessBusy(false);
    if (!res.ok) {
      setError(res.error ?? "Could not log in to user account.");
      return;
    }
    router.push(res.redirectTo);
    router.refresh();
  }

  async function handleAddInternalNote(event: React.FormEvent) {
    event.preventDefault();
    if (!activeTicket || !noteInput.trim() || savingNote) return;
    setSavingNote(true);
    setError("");
    const res = await platformSupportAddNoteAction(activeTicket.id, noteInput);
    setSavingNote(false);
    if (!res.ok) {
      setError(res.error ?? "Could not save note.");
      return;
    }
    setData(res.snapshot);
    setNoteInput("");
  }

  async function handleAccountTool(tool: "unlock" | "reset_mfa" | "temp_password") {
    if (!activeTicket || !ticketUser) return;
    const labels = {
      unlock: `Unlock and unblock ${ticketUser.displayName}'s account?`,
      reset_mfa: `Reset 2FA authenticator for ${ticketUser.displayName}? They will need to re-enrol.`,
      temp_password: `Generate a one-time temporary password for ${ticketUser.displayName}? This replaces their current password.`,
    };
    if (!(await confirmDialog(labels[tool]))) return;
    setError("");
    setFeedback("");
    const res = await platformSupportAccountToolAction({
      ticketId: activeTicket.id,
      targetUserId: ticketUser.id,
      tool,
    });
    if (!res.ok) {
      setError(res.error ?? "Action failed.");
      return;
    }
    setData(res.snapshot);
    if ("tempPassword" in res && res.tempPassword) {
      setIssuedTempPass({ userName: ticketUser.displayName, password: res.tempPassword });
    } else {
      setFeedback(
        tool === "unlock"
          ? `${ticketUser.displayName}'s account has been unlocked.`
          : `2FA authenticator reset for ${ticketUser.displayName}.`,
      );
    }
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Headphones size={24} />}
        title="Support"
        subtitle={
          isPlatform
            ? "Chat with users in real time, run account diagnostics, and request consent-gated account login to fix issues directly."
            : "Call, text, WhatsApp, or email your dedicated TechHub Support team when needed."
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

      {!isPlatform && (() => {
        const contact = resolvePlatformConfig(data.platformConfig).publicContact ?? DEFAULT_PUBLIC_CONTACT;
        const phones = contact.phones?.length ? contact.phones : DEFAULT_PUBLIC_CONTACT.phones;
        const primaryPhone = phones[0] || "+233 550 425 321";
        const waDigits = primaryPhone.replace(/[^0-9]/g, "");
        const supportEmail = contact.email || DEFAULT_PUBLIC_CONTACT.email;
        return (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-xs shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)]/10 px-2.5 py-1 font-bold text-[var(--primary)]">
                <Headphones size={13} /> TechHub Support Desk
              </span>
              {phones.map((phone) => (
                <a
                  key={phone}
                  href={`tel:${phone.replace(/[^0-9+]/g, "")}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 font-semibold text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                >
                  <Phone size={12} className="text-[var(--primary)]" /> {phone}
                </a>
              ))}
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1 font-semibold text-[#128C7E] dark:text-[#25D366] transition hover:bg-[#25D366]/20"
              >
                <MessageCircle size={12} /> WhatsApp: {primaryPhone}
              </a>
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 px-2.5 py-1 font-semibold text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
              >
                <Mail size={12} className="text-[var(--primary)]" /> {supportEmail}
              </a>
            </div>
          </section>
        );
      })()}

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
        <aside className={`aegis-support-list ${mobileShowChat && activeTicket ? "hidden xl:flex" : "flex"}`}>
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
                    onClick={() => {
                      setActiveId(ticket.id);
                      setMobileShowChat(true);
                    }}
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
                          {ticket.accessRequest?.status === "pending" && (
                            <span className="aegis-pill amber !px-2 !py-0.5 !text-[0.68rem]">
                              Access Requested
                            </span>
                          )}
                          {(ticket.accessRequest?.status === "approved" || ticket.accessRequest?.status === "active") && (
                            <span className="aegis-pill green !px-2 !py-0.5 !text-[0.68rem]">
                              {ticket.accessRequest.status === "active" ? "In Session" : "Access Approved"}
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
        <section ref={chatPaneRef} className={`aegis-support-chat ${mobileShowChat && activeTicket ? "flex" : "hidden xl:flex"}`}>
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
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,var(--surface))] px-3.5 py-3 sm:px-5 sm:py-3.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <button
                    type="button"
                    className="icon-btn mt-0.5 grid h-8 w-8 shrink-0 xl:hidden"
                    aria-label="Back to conversations"
                    onClick={() => setMobileShowChat(false)}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-sm font-bold text-[var(--ink)] sm:text-base">{activeTicket.subject}</h2>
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
                </div>

                {isPlatform && canSupport && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canAssist && assistEnabledGlobally && activeTicket.status !== "closed" && ticketUser && (
                      accessReadyToEnter ? (
                        <button
                          type="button"
                          disabled={accessBusy}
                          className="btn slim !rounded-xl !px-3 !py-1.5 !text-xs"
                          style={{ background: "var(--success)" }}
                          onClick={() => void handleEnterAccount()}
                        >
                          <LogIn size={13} /> {accessBusy ? "Entering…" : `Login as ${accessReq?.targetUserName}`}
                        </button>
                      ) : !accessPending ? (
                        <button
                          type="button"
                          className="btn slim !rounded-xl !px-3 !py-1.5 !text-xs"
                          onClick={() => {
                            setAccessTargetUserId(ticketUser.id);
                            setAccessDuration(Math.min(30, cfg.maxImpersonationMinutes));
                            setAccessModalOpen(true);
                          }}
                        >
                          <KeyRound size={13} /> Request Account Access
                        </button>
                      ) : null
                    )}
                    {canAssist && ticketUser && (
                      <button
                        type="button"
                        className={`btn ghost slim !rounded-xl !px-2.5 !py-1.5 !text-xs ${toolsOpen ? "!border-[var(--primary)] !text-[var(--primary)]" : ""}`}
                        onClick={() => setToolsOpen((v) => !v)}
                        title="Account diagnostic & support tools"
                      >
                        <Wrench size={13} /> Tools
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn ghost slim !rounded-xl !px-2.5 !py-1.5 !text-xs ${notesOpen ? "!border-[var(--primary)] !text-[var(--primary)]" : ""}`}
                      onClick={() => setNotesOpen((v) => !v)}
                      title="Private internal support notes"
                    >
                      <StickyNote size={13} /> Notes{(activeTicket.internalNotes?.length ?? 0) > 0 ? ` (${activeTicket.internalNotes!.length})` : ""}
                    </button>
                    <select
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)]"
                      aria-label="Conversation priority"
                      value={activeTicket.priority ?? "normal"}
                      onChange={async (e) => {
                        const res = await platformSupportUpdateMetaAction({
                          ticketId: activeTicket.id,
                          priority: e.target.value as "low" | "normal" | "high" | "urgent",
                        });
                        if (res.ok && res.snapshot) setData(res.snapshot);
                      }}
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                    <select
                      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)]"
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

              {/* Assisted Account Access Status / Consent Strip */}
              {accessReq && (accessPending || accessReadyToEnter) && (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3 text-xs"
                  style={{
                    background: accessReadyToEnter
                      ? "color-mix(in oklab, var(--success) 11%, var(--surface))"
                      : "color-mix(in oklab, var(--warning) 12%, var(--surface))",
                  }}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg"
                      style={{
                        background: accessReadyToEnter
                          ? "color-mix(in oklab, var(--success) 18%, transparent)"
                          : "color-mix(in oklab, var(--warning) 18%, transparent)",
                        color: accessReadyToEnter ? "var(--success)" : "var(--warning)",
                      }}
                    >
                      {accessReadyToEnter ? <UserCheck size={15} /> : <ShieldAlert size={15} />}
                    </span>
                    <div className="min-w-0">
                      {accessPending ? (
                        isPlatform ? (
                          <>
                            <p className="font-bold text-[var(--ink)]">
                              Waiting for {accessReq.targetUserName} to approve account access ({accessReq.durationMinutes} min)
                            </p>
                            <p className="mt-0.5 text-[var(--muted)]">Reason: {accessReq.reason}</p>
                          </>
                        ) : (
                          <>
                            <p className="font-bold text-[var(--ink)]">
                              {accessReq.requestedByAdminName} (Platform Support) requests permission to log in to your account for {accessReq.durationMinutes} min
                            </p>
                            <p className="mt-0.5 text-[var(--muted)]">
                              Reason: <strong className="text-[var(--ink)]">{accessReq.reason}</strong> · All actions are audit-logged and you can revoke access anytime.
                            </p>
                          </>
                        )
                      ) : (
                        <>
                          <p className="font-bold text-[var(--ink)]">
                            {isPlatform
                              ? `${accessReq.targetUserName} approved assisted access${accessReq.status === "active" ? " (Session Active)" : ""}`
                              : `Assisted support access granted to ${accessReq.requestedByAdminName}`}
                          </p>
                          <p className="mt-0.5 text-[var(--muted)]">
                            Expires {accessReq.expiresAt ? formatChatTime(accessReq.expiresAt) : `in ${accessReq.durationMinutes}m`} · Reason: {accessReq.reason}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isPlatform && accessPending && (
                      <>
                        <button
                          type="button"
                          disabled={accessBusy}
                          className="btn slim !rounded-xl !px-3 !py-1.5 !text-xs"
                          onClick={() => void handleRespondAccess("approved")}
                        >
                          <CheckCircle2 size={13} /> {accessBusy ? "Saving…" : "Approve Access"}
                        </button>
                        <button
                          type="button"
                          disabled={accessBusy}
                          className="btn ghost slim !rounded-xl !px-3 !py-1.5 !text-xs"
                          onClick={() => void handleRespondAccess("declined")}
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {isPlatform && accessReadyToEnter && canAssist && (
                      <button
                        type="button"
                        disabled={accessBusy}
                        className="btn slim !rounded-xl !px-3 !py-1.5 !text-xs"
                        style={{ background: "var(--success)" }}
                        onClick={() => void handleEnterAccount()}
                      >
                        <LogIn size={13} /> {accessBusy ? "Entering…" : `Login to ${accessReq.targetUserName}'s Account`}
                      </button>
                    )}
                    {(accessReadyToEnter || (isPlatform && accessPending)) && (
                      <button
                        type="button"
                        disabled={accessBusy}
                        className="btn ghost slim !rounded-xl !px-3 !py-1.5 !text-xs"
                        style={{ color: "var(--danger)" }}
                        onClick={() => void handleRevokeAccess()}
                      >
                        <ShieldOff size={13} /> {isPlatform && accessPending ? "Cancel Request" : "Revoke Access"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Platform Admin Quick Account Diagnostic & Fix Tools */}
              {isPlatform && canAssist && toolsOpen && ticketUser && (
                <div className="border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-5 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--ink)]">{ticketUser.displayName}</span>
                      <span className="font-mono text-[var(--muted)]">{ticketUser.email}</span>
                      <span className="pill">{ticketUser.role.replaceAll("_", " ")}</span>
                      <span className={`pill ${ticketUser.blocked ? "bad" : "ok"}`}>
                        {ticketUser.blocked ? "Blocked" : ticketUser.lockedUntil ? "Locked" : "Active"}
                      </span>
                      <span className={`pill ${ticketUser.mfaEnabled ? "ok" : "wait"}`}>
                        2FA {ticketUser.mfaEnabled ? "On" : "Off"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button type="button" className="btn ghost slim !px-2.5 !py-1 !text-xs" onClick={() => void handleAccountTool("unlock")}>
                        <Unlock size={12} /> Unlock Account
                      </button>
                      {ticketUser.mfaEnabled && (
                        <button type="button" className="btn ghost slim !px-2.5 !py-1 !text-xs" onClick={() => void handleAccountTool("reset_mfa")}>
                          <ShieldOff size={12} /> Reset 2FA
                        </button>
                      )}
                      <button type="button" className="btn ghost slim !px-2.5 !py-1 !text-xs" onClick={() => void handleAccountTool("temp_password")}>
                        <Lock size={12} /> Issue Temp Password
                      </button>
                    </div>
                  </div>
                  {issuedTempPass && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-2">
                      <span>
                        Temporary password for <strong>{issuedTempPass.userName}</strong>:{" "}
                        <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono font-bold text-[var(--ink)]">{issuedTempPass.password}</code>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                          onClick={async () => {
                            await navigator.clipboard.writeText(issuedTempPass.password);
                            setCopiedPass(true);
                            window.setTimeout(() => setCopiedPass(false), 1800);
                          }}
                        >
                          {copiedPass ? <Check size={12} /> : <Copy size={12} />} {copiedPass ? "Copied" : "Copy"}
                        </button>
                        <button type="button" className="text-[var(--muted)] hover:text-[var(--ink)]" onClick={() => setIssuedTempPass(null)}>
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Internal Admin-Only Notes Panel */}
              {isPlatform && notesOpen && (
                <div className="border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--warning)_7%,var(--surface))] px-5 py-3 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink)]">
                      <StickyNote size={13} className="text-[var(--warning)]" /> Internal Support Notes (Hidden from Customer)
                    </span>
                    <button type="button" className="text-[var(--muted)] hover:text-[var(--ink)]" onClick={() => setNotesOpen(false)}>
                      Close
                    </button>
                  </div>
                  <form onSubmit={handleAddInternalNote} className="flex gap-2">
                    <input
                      className="field flex-1 !py-1.5 !text-xs"
                      placeholder="Add a private handover note for other platform support officers…"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                    />
                    <button type="submit" disabled={savingNote || !noteInput.trim()} className="btn slim !py-1.5 !text-xs">
                      Add Note
                    </button>
                  </form>
                  {(activeTicket.internalNotes ?? []).length > 0 && (
                    <ul className="space-y-1.5 max-h-32 overflow-auto">
                      {activeTicket.internalNotes!.map((n) => (
                        <li key={n.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                          <div className="flex items-center justify-between text-[0.68rem] text-[var(--muted)]">
                            <strong className="text-[var(--ink)]">{n.authorName}</strong>
                            <span>{formatChatTime(n.at)}</span>
                          </div>
                          <p className="mt-0.5 text-[var(--ink)]">{n.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex-1 space-y-3 overflow-auto p-5" style={{ maxHeight: "26rem" }}>
                <AnimatePresence initial={false}>
                  {activeMessages.map((msg) => {
                    const isMine = msg.senderRole === myRole;
                    const isAdminSender = msg.senderRole === "platform_admin";
                    const isSystemEvent = Boolean(msg.kind && msg.kind !== "text");
                    if (isSystemEvent) {
                      const eventTone =
                        msg.kind === "access_approved" || msg.kind === "access_started"
                          ? "var(--success)"
                          : msg.kind === "access_declined" || msg.kind === "access_revoked"
                            ? "var(--danger)"
                            : "var(--primary)";
                      return (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.2 }}
                          className="mx-auto max-w-lg rounded-2xl border px-4 py-2.5 text-center text-xs"
                          style={{
                            borderColor: `color-mix(in oklab, ${eventTone} 30%, var(--line))`,
                            background: `color-mix(in oklab, ${eventTone} 8%, var(--surface))`,
                          }}
                        >
                          <p className="font-bold text-[var(--ink)]">{msg.body}</p>
                          <p className="mt-1 text-[0.68rem] text-[var(--muted)]">
                            {msg.senderName} · {formatChatTime(msg.at)}
                          </p>
                        </motion.div>
                      );
                    }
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

      {accessModalOpen && isPlatform && activeTicket && (
        <Modal title="Request Assisted Account Login" onClose={() => setAccessModalOpen(false)}>
          <form onSubmit={handleRequestAccess} className="space-y-4">
            <p className="text-sm text-[var(--muted)]">
              Ask the user for explicit temporary permission to log into their account and resolve the issue directly on their dashboard. Nothing is accessed until they click <strong>Approve Access</strong>.
            </p>
            <label className="field-label">
              Target User Account
              <select
                className="field"
                value={accessTargetUserId || ticketUser?.id || ""}
                onChange={(e) => setAccessTargetUserId(e.target.value)}
                required
              >
                {workspaceUsers
                  .filter((u) => !u.blocked)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.displayName} ({u.role.replaceAll("_", " ")} · {u.email})
                    </option>
                  ))}
              </select>
            </label>
            <label className="field-label">
              Access Window Duration
              <select
                className="field"
                value={accessDuration}
                onChange={(e) => setAccessDuration(Number(e.target.value))}
              >
                {[5, 10, 15, 30, 45, 60]
                  .filter((m) => m <= cfg.maxImpersonationMinutes)
                  .map((mins) => (
                    <option key={mins} value={mins}>
                      {mins} minutes (auto-expires)
                    </option>
                  ))}
              </select>
            </label>
            <label className="field-label">
              Reason shown to the user
              <textarea
                className="field min-h-24"
                required
                minLength={5}
                maxLength={300}
                placeholder="e.g., Log in to configure your leave approval chain and add the missing branch structure."
                value={accessReason}
                onChange={(e) => setAccessReason(e.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn ghost slim !rounded-xl" onClick={() => setAccessModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={accessBusy} className="btn slim !rounded-xl !px-5">
                <KeyRound size={14} /> {accessBusy ? "Sending Request…" : "Send Permission Request"}
              </button>
            </div>
          </form>
        </Modal>
      )}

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
