"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  deleteEntriesAction,
  deleteEntryAction,
  markAllMessagesReadAction,
  markMessagesReadAction,
  sendMessageAction,
} from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { confirmDialog } from "@/components/workspace/confirm-modal";
import { Face, Modal, PageHead, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { messageRecipients, type MessageAudience } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { DirectMessage, MessageAttachment } from "@/lib/types";

const MAX_FILE_BYTES = 2_600_000; // ~2.6 MB raw (~3.5 MB base64)
const ACCEPT_FILES =
  "image/png,image/jpeg,image/webp,image/gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv";

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}

export function MessagesScreen() {
  const { data, setData, user, copy, tx, orgName } = useWorkspace();
  const isAdmin = user.role === "institution_admin" || user.role === "hr";

  const [viewMode, setViewMode] = useState<"chat" | "admin">("chat");
  const [filterTab, setFilterTab] = useState<"all" | "unread" | "broadcast">("all");
  const [audience, setAudience] = useState<MessageAudience>("team");
  const [peerId, setPeerId] = useState("");
  const [pickedRecipientIds, setPickedRecipientIds] = useState<string[]>([]);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [body, setBody] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  const [error, setError] = useState("");
  const [sentNote, setSentNote] = useState("");
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lightboxImage, setLightboxImage] = useState<MessageAttachment | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const allReachable = useMemo(() => messageRecipients(data, user, "team"), [data, user]);
  const recipients = useMemo(() => messageRecipients(data, user, audience), [audience, data, user]);
  const messages = useMemo(() => data.messages ?? [], [data.messages]);

  const totalUnread = useMemo(
    () => messages.filter((m) => m.toUserId === user.id && !m.read).length,
    [messages, user.id],
  );

  // Per-contact metadata (last message, unread count) sorted WhatsApp-style (most recent / unread first)
  const contactsWithMeta = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    const source = filterTab === "broadcast" ? recipients : allReachable;
    const enriched = source.map((contact) => {
      const pairMsgs = messages.filter(
        (m) =>
          (m.fromUserId === user.id && m.toUserId === contact.id) ||
          (m.fromUserId === contact.id && m.toUserId === user.id),
      );
      // messages are stored newest-first
      const lastMsg = pairMsgs[0];
      const unread = pairMsgs.filter((m) => m.fromUserId === contact.id && m.toUserId === user.id && !m.read).length;
      const lastTime = lastMsg ? new Date(lastMsg.at).getTime() || 0 : 0;
      const matchedPerson = data.people.find(
        (p) => contact.id === `person:${p.id}` || data.users.some((u) => u.id === contact.id && u.personId === p.id),
      );
      return { contact, lastMsg, unread, lastTime, sex: matchedPerson?.sex };
    });

    return enriched
      .filter((entry) => {
        if (filterTab === "unread" && entry.unread === 0) return false;
        if (!q) return true;
        const c = entry.contact;
        return `${c.displayName} ${c.username} ${c.email} ${c.role} ${c.unitName ?? ""} ${c.jobTitle ?? ""}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (b.unread !== a.unread) return b.unread - a.unread;
        if (b.lastTime !== a.lastTime) return b.lastTime - a.lastTime;
        return a.contact.displayName.localeCompare(b.contact.displayName);
      });
  }, [allReachable, data.people, data.users, filterTab, messages, recipientQuery, recipients, user.id]);

  // Honor ?peer= query parameter or auto-select first active conversation on desktop
  useEffect(() => {
    if (typeof window === "undefined") return;
    const requestedPeer = new URLSearchParams(window.location.search).get("peer");
    if (requestedPeer && allReachable.some((row) => row.id === requestedPeer)) {
      setPeerId(requestedPeer);
    }
  }, [allReachable]);

  useEffect(() => {
    if (peerId && !allReachable.some((row) => row.id === peerId)) setPeerId("");
  }, [peerId, allReachable]);

  // Mark messages from active peer as read automatically when opening their chat
  useEffect(() => {
    if (!peerId) return;
    const hasUnread = messages.some((m) => m.toUserId === user.id && m.fromUserId === peerId && !m.read);
    if (!hasUnread) return;
    void markMessagesReadAction(peerId).then((result) => {
      if (result.ok && result.snapshot) setData(result.snapshot);
    });
  }, [messages, peerId, setData, user.id]);

  const activeContact = useMemo(
    () => contactsWithMeta.find((c) => c.contact.id === peerId) ?? null,
    [contactsWithMeta, peerId],
  );

  // Chronological thread (oldest -> newest like WhatsApp)
  const thread = useMemo(
    () =>
      messages
        .filter((m) => {
          if (!peerId) return false;
          return (
            (m.fromUserId === user.id && m.toUserId === peerId) ||
            (m.fromUserId === peerId && m.toUserId === user.id)
          );
        })
        .slice()
        .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
    [messages, peerId, user.id],
  );

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [peerId, thread.length]);

  const validPickedRecipients = useMemo(
    () => pickedRecipientIds.filter((id) => allReachable.some((u) => u.id === id)),
    [allReachable, pickedRecipientIds],
  );
  const validSelected = useMemo(
    () => selectedIds.filter((id) => messages.some((m) => m.id === id)),
    [messages, selectedIds],
  );

  function userName(id: string) {
    const foundUser = data.users.find((row) => row.id === id);
    if (foundUser) return foundUser.displayName;
    if (id.startsWith("person:")) {
      const pid = id.slice("person:".length);
      const person = data.people.find((p) => p.id === pid);
      if (person) return `${person.firstName} ${person.lastName}`.trim();
    }
    return "Unknown";
  }

  function handleAttachFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError("");
    const incoming = Array.from(fileList).slice(0, 5 - pendingAttachments.length);
    if (incoming.length === 0) {
      setError("You can attach up to 5 files per message.");
      return;
    }

    for (const file of incoming) {
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" is larger than 2.5 MB. Please choose a smaller file.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result ?? "");
        if (!dataUrl.startsWith("data:")) return;
        const mimeType = file.type || dataUrl.slice(5, dataUrl.indexOf(";")) || "application/octet-stream";
        const item: MessageAttachment = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType,
          size: file.size,
          kind: mimeType.startsWith("image/") ? "image" : "document",
          dataUrl,
        };
        setPendingAttachments((prev) => [...prev.slice(0, 4), item]);
      };
      reader.readAsDataURL(file);
    }
  }

  async function handleSend(options?: { broadcast?: boolean }) {
    const cleanText = body.trim();
    if (!cleanText && pendingAttachments.length === 0) return;
    if (pending) return;

    const targetIds = options?.broadcast
      ? undefined
      : filterTab === "broadcast" && validPickedRecipients.length > 0
        ? validPickedRecipients
        : peerId
          ? [peerId]
          : validPickedRecipients.length > 0
            ? validPickedRecipients
            : undefined;

    if (!options?.broadcast && (!targetIds || targetIds.length === 0)) {
      setError("Choose a person to chat with first.");
      return;
    }

    setPending(true);
    setError("");
    setSentNote("");
    try {
      const result = await sendMessageAction({
        audience,
        body: cleanText,
        toUserIds: targetIds,
        attachments: pendingAttachments.length ? pendingAttachments : undefined,
      });
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not send message.");
      } else {
        setData(result.snapshot);
        setBody("");
        setPendingAttachments([]);
        if (options?.broadcast || (targetIds && targetIds.length > 1)) {
          const count = "sentCount" in result && result.sentCount ? result.sentCount : (targetIds?.length ?? recipients.length);
          setSentNote(`Message sent to ${count} recipient${count === 1 ? "" : "s"}.`);
        }
        if (targetIds && targetIds.length === 1) {
          setPeerId(targetIds[0]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setPending(false);
    }
  }

  async function handleSingleDelete(id: string) {
    setError("");
    const result = await deleteEntryAction("message", id);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not delete message.");
    else {
      setData(result.snapshot);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
  }

  async function handleBulkDelete() {
    if (!validSelected.length) return;
    if (!(await confirmDialog(`Delete ${validSelected.length} selected message${validSelected.length === 1 ? "" : "s"}?`))) return;
    setDeleting(true);
    setError("");
    const result = await deleteEntriesAction("message", validSelected);
    setDeleting(false);
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not delete selected messages.");
    } else {
      setData(result.snapshot);
      setSelectedIds([]);
      setSentNote(`Deleted ${validSelected.length} message${validSelected.length === 1 ? "" : "s"}.`);
    }
  }

  async function handleMarkAllRead() {
    setError("");
    const result = await markAllMessagesReadAction();
    if (result.ok && result.snapshot) {
      setData(result.snapshot);
      setSentNote("All messages marked as read.");
    }
  }

  function snippetFor(msg?: DirectMessage): string {
    if (!msg) return "Tap to start chatting";
    const prefix = msg.fromUserId === user.id ? "You: " : "";
    if (msg.body.trim()) return `${prefix}${msg.body}`;
    if (msg.attachments?.length) {
      const first = msg.attachments[0];
      return `${prefix}${first.kind === "image" ? "📷 Photo" : `📄 ${first.name}`}`;
    }
    return `${prefix}Message`;
  }

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<MessageSquare size={22} />}
        title={copy("ui.messagesTitle")}
        subtitle="Instant team messaging with unread badges, photos, and document sharing."
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-messages`,
                sheetName: "Messages",
                headers: ["Date", "From", "To", "Status", "Message", "Attachments"],
                rows: (viewMode === "admin" && isAdmin ? messages : (thread.length ? thread : messages.filter((m) => m.fromUserId === user.id || m.toUserId === user.id))).map((m) => [
                  m.at,
                  userName(m.fromUserId),
                  userName(m.toUserId),
                  m.read ? "Read" : "Unread",
                  m.body,
                  (m.attachments ?? []).map((a) => a.name).join(", "),
                ]),
              })}
            />
            {totalUnread > 0 && (
              <button type="button" className="btn ghost slim" onClick={() => void handleMarkAllRead()}>
                <CheckCheck size={14} /> Mark all read ({totalUnread})
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                className={viewMode === "admin" ? "btn slim" : "btn ghost slim"}
                onClick={() => {
                  setViewMode((v) => (v === "admin" ? "chat" : "admin"));
                  setSelectedIds([]);
                }}
              >
                <Shield size={14} /> {viewMode === "admin" ? "Back to Chats" : `Moderate All (${messages.length})`}
              </button>
            )}
          </>
        )}
      />

      <FlashBanner tone="error" message={error} onClose={() => setError("")} />
      <FlashBanner tone="success" message={sentNote} onClose={() => setSentNote("")} />

      {viewMode === "admin" && isAdmin ? (
        <section className="panel">
          <div className="panel-head">
            <h2>All Organisation Messages</h2>
            <span className="text-xs text-[var(--muted)]">Admin moderation: review or delete single/multiple messages</span>
          </div>
          <BulkActionBar
            selectedCount={validSelected.length}
            totalCount={messages.length}
            allSelected={messages.length > 0 && validSelected.length === messages.length}
            onToggleAll={() => setSelectedIds(validSelected.length === messages.length ? [] : messages.map((m) => m.id))}
            onClear={() => setSelectedIds([])}
            onDelete={() => void handleBulkDelete()}
            deleting={deleting}
          />
          {messages.length === 0 ? (
            <p className="py-6 text-sm text-[var(--muted)]">No messages have been sent yet.</p>
          ) : (
            <div className="space-y-2">
              {messages.map((msg) => {
                const checked = validSelected.includes(msg.id);
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-sm transition ${
                      checked ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]" : "border-[var(--line)] bg-[var(--surface)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                      checked={checked}
                      onChange={() => setSelectedIds((prev) => prev.includes(msg.id) ? prev.filter((i) => i !== msg.id) : [...prev, msg.id])}
                      aria-label={`Select message from ${userName(msg.fromUserId)}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{userName(msg.fromUserId)}</span>
                        <span className="text-xs text-[var(--muted)]">→ {userName(msg.toUserId)}</span>
                        <span className={`pill ${msg.read ? "muted" : "ok"}`}>{msg.read ? "Read" : "Unread"}</span>
                        {(msg.attachments?.length ?? 0) > 0 && (
                          <span className="pill info">{msg.attachments!.length} file{msg.attachments!.length === 1 ? "" : "s"}</span>
                        )}
                        <span className="ml-auto text-xs text-[var(--muted)]">{ago(msg.at)}</span>
                      </div>
                      <p className="mt-1 text-[var(--muted)]">{msg.body || "(Attachment only)"}</p>
                    </div>
                    <button
                      type="button"
                      className="icon-btn grid shrink-0"
                      aria-label="Delete message"
                      onClick={() => void handleSingleDelete(msg.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        /* ==================== WHATSAPP-STYLE SPLIT CHAT WORKSPACE ==================== */
        <div className="grid min-h-[calc(100dvh-13.5rem)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-sm sm:rounded-3xl lg:min-h-[38rem] lg:grid-cols-[340px_1fr]">
          {/* LEFT SIDEBAR: CHATS & CONTACTS LIST */}
          <aside className={`flex flex-col border-r border-[var(--line)] bg-[var(--surface)] ${peerId ? "hidden lg:flex" : "flex"}`}>
            <div className="space-y-3 border-b border-[var(--line)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold">Chats</h2>
                <div className="flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-0.5 text-[0.72rem]">
                  <button
                    type="button"
                    onClick={() => setFilterTab("all")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${filterTab === "all" ? "bg-[var(--primary)] text-white" : "text-[var(--muted)]"}`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("unread")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${filterTab === "unread" ? "bg-emerald-600 text-white" : "text-[var(--muted)]"}`}
                  >
                    Unread{totalUnread > 0 ? ` (${totalUnread})` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("broadcast")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${filterTab === "broadcast" ? "bg-[var(--primary)] text-white" : "text-[var(--muted)]"}`}
                  >
                    Group
                  </button>
                </div>
              </div>

              <label className="icon-field block">
                <Search size={14} />
                <input
                  className="field !rounded-xl !py-2 !text-xs"
                  placeholder="Search people or start a chat…"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  aria-label="Search contacts"
                />
              </label>

              {filterTab === "broadcast" && (
                <div className="space-y-1.5">
                  <select
                    className="field !py-1.5 !text-xs"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as MessageAudience)}
                    aria-label="Broadcast audience"
                  >
                    <option value="team">Team / Direct Reach</option>
                    <option value="regional_director">Regional Directors</option>
                    <option value="branch_manager">Branch Managers</option>
                    <option value="supervisor">Supervisors</option>
                    <option value="employee">All Employees</option>
                  </select>
                  <div className="flex items-center justify-between text-[0.7rem] text-[var(--muted)]">
                    <span>{validPickedRecipients.length} selected for group send</span>
                    <button
                      type="button"
                      className="font-semibold text-[var(--primary)] hover:underline"
                      onClick={() => {
                        const visibleIds = contactsWithMeta.map((c) => c.contact.id);
                        const allOn = visibleIds.every((id) => validPickedRecipients.includes(id));
                        setPickedRecipientIds(allOn ? [] : visibleIds);
                      }}
                    >
                      {contactsWithMeta.length > 0 && contactsWithMeta.every((c) => validPickedRecipients.includes(c.contact.id)) ? "Clear all" : "Select all"}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scrollable Contact / Conversation List */}
            <div className="flex-1 divide-y divide-[var(--line)]/60 overflow-y-auto max-h-[calc(100dvh-21rem)] lg:max-h-[34rem]">
              {contactsWithMeta.map(({ contact, lastMsg, unread, sex }) => {
                const isActive = peerId === contact.id;
                const isPicked = validPickedRecipients.includes(contact.id);
                return (
                  <div
                    key={contact.id}
                    className={`flex items-center gap-2.5 px-3.5 py-3 transition cursor-pointer ${
                      isActive
                        ? "bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))]"
                        : "hover:bg-[color-mix(in_oklab,var(--ink)_4%,transparent)]"
                    }`}
                    onClick={() => {
                      if (filterTab === "broadcast") {
                        setPickedRecipientIds((prev) =>
                          prev.includes(contact.id) ? prev.filter((id) => id !== contact.id) : [...prev, contact.id],
                        );
                      } else {
                        setPeerId(contact.id);
                      }
                    }}
                  >
                    {filterTab === "broadcast" && (
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                        checked={isPicked}
                        onChange={() => undefined}
                        aria-label={`Select ${contact.displayName}`}
                      />
                    )}
                    {/* Avatar with WhatsApp-style Unread Count Badge directly on profile */}
                    <div className="relative shrink-0">
                      <Face name={contact.displayName} src={contact.avatarDataUrl} sex={sex} size={44} />
                      {unread > 0 && (
                        <span
                          className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1 text-[0.65rem] font-extrabold text-white shadow ring-2 ring-[var(--surface)]"
                          aria-label={`${unread} unread message${unread === 1 ? "" : "s"}`}
                        >
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className={`truncate text-sm ${unread > 0 ? "font-bold text-[var(--ink)]" : "font-semibold text-[var(--ink)]"}`}>
                          {contact.displayName}
                        </p>
                        {lastMsg && (
                          <span className={`shrink-0 text-[0.68rem] ${unread > 0 ? "font-bold text-emerald-600 dark:text-emerald-400" : "text-[var(--muted)]"}`}>
                            {ago(lastMsg.at)}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className={`truncate text-xs ${unread > 0 ? "font-semibold text-[var(--ink)]" : "text-[var(--muted)]"}`}>
                          {snippetFor(lastMsg)}
                        </p>
                        {unread > 0 && (
                          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[0.65rem] font-bold text-white">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {contactsWithMeta.length === 0 && (
                <div className="p-6 text-center text-xs text-[var(--muted)]">
                  {filterTab === "unread" ? "All caught up! No unread chats." : "No matching colleagues found."}
                </div>
              )}
            </div>
          </aside>

          {/* RIGHT PANE: ACTIVE WHATSAPP-STYLE CHAT THREAD */}
          <section className={`flex flex-col bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] ${!peerId && filterTab !== "broadcast" ? "hidden lg:flex" : "flex"}`}>
            {filterTab === "broadcast" ? (
              /* Group / Broadcast Mode Header */
              <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]">
                    <Users size={18} />
                  </span>
                  <div>
                    <p className="font-bold text-sm">Group / Broadcast Message</p>
                    <p className="text-xs text-[var(--muted)]">
                      {validPickedRecipients.length > 0
                        ? `Sending to ${validPickedRecipients.length} selected colleague${validPickedRecipients.length === 1 ? "" : "s"}`
                        : `Check people on the left, or broadcast to all ${recipients.length} in this group`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn ghost slim !text-xs"
                  onClick={() => {
                    setFilterTab("all");
                    setPickedRecipientIds([]);
                  }}
                >
                  Done
                </button>
              </header>
            ) : activeContact ? (
              /* Direct 1-on-1 Chat Header */
              <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    className="icon-btn grid h-8 w-8 lg:hidden"
                    aria-label="Back to chats"
                    onClick={() => setPeerId("")}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <Face
                    name={activeContact.contact.displayName}
                    src={activeContact.contact.avatarDataUrl}
                    sex={activeContact.sex}
                    size={40}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{activeContact.contact.displayName}</p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {activeContact.contact.jobTitle || activeContact.contact.role.replaceAll("_", " ")}
                      {activeContact.contact.unitName ? ` · ${activeContact.contact.unitName}` : ""}
                    </p>
                  </div>
                </div>
                <span className="hidden text-xs text-[var(--muted)] sm:inline">
                  {thread.length} message{thread.length === 1 ? "" : "s"}
                </span>
              </header>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-3xl bg-[color-mix(in_oklab,var(--primary)_12%,var(--surface))] text-[var(--primary)]">
                  <MessageSquare size={28} />
                </span>
                <h3 className="mt-4 text-lg font-bold">Select a conversation</h3>
                <p className="mt-1 max-w-sm text-sm text-[var(--muted)]">
                  Click any colleague on the left to open their chat, read unread messages, and share text, photos, or documents.
                </p>
              </div>
            )}

            {/* Chat Messages Stream */}
            {(activeContact || filterTab === "broadcast") && (
              <>
                <div
                  className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3.5 sm:px-4 sm:py-4 max-h-[calc(100dvh-22rem)] lg:max-h-[28rem]"
                  style={{
                    backgroundImage:
                      "radial-gradient(color-mix(in oklab, var(--ink) 5%, transparent) 1px, transparent 1px)",
                    backgroundSize: "18px 18px",
                  }}
                >
                  {filterTab === "broadcast" ? (
                    <div className="mx-auto max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 text-center space-y-3">
                      <p className="text-sm font-semibold">
                        {validPickedRecipients.length > 0
                          ? `Ready to message ${validPickedRecipients.length} colleague${validPickedRecipients.length === 1 ? "" : "s"}`
                          : "Select colleagues on the left or broadcast to everyone in the chosen audience."}
                      </p>
                      {validPickedRecipients.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {validPickedRecipients.map((id) => (
                            <span key={id} className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium">
                              {userName(id)}
                              <button
                                type="button"
                                aria-label={`Remove ${userName(id)}`}
                                onClick={() => setPickedRecipientIds((prev) => prev.filter((item) => item !== id))}
                              >
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      {recipients.length > 0 && validPickedRecipients.length === 0 && (
                        <button
                          type="button"
                          className="btn ghost slim"
                          disabled={pending || (!body.trim() && pendingAttachments.length === 0)}
                          onClick={() => void handleSend({ broadcast: true })}
                        >
                          <Users size={14} /> Broadcast to all {recipients.length} in selected group
                        </button>
                      )}
                    </div>
                  ) : thread.length === 0 ? (
                    <div className="py-12 text-center">
                      <span className="inline-block rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-1.5 text-xs text-[var(--muted)]">
                        Start a conversation with <strong>{activeContact?.contact.displayName}</strong> — send text, images, or documents below.
                      </span>
                    </div>
                  ) : (
                    thread.map((msg, idx) => {
                      const mine = msg.fromUserId === user.id;
                      const prevDay = idx > 0 ? dayLabel(thread[idx - 1].at) : "";
                      const curDay = dayLabel(msg.at);
                      const showDayDivider = curDay !== prevDay;
                      const attachments = msg.attachments ?? [];

                      return (
                        <div key={msg.id} className="space-y-2">
                          {showDayDivider && (
                            <div className="flex justify-center py-1">
                              <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-0.5 text-[0.68rem] font-semibold text-[var(--muted)] shadow-xs">
                                {curDay}
                              </span>
                            </div>
                          )}
                          <div className={`group flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"}`}>
                            {mine && (
                              <button
                                type="button"
                                onClick={() => void handleSingleDelete(msg.id)}
                                title="Delete message"
                                aria-label="Delete message"
                                className="mb-1 rounded-full p-1 text-[var(--muted)] opacity-60 transition hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] lg:opacity-0 lg:group-hover:opacity-100"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                                mine
                                  ? "rounded-br-sm bg-emerald-600 text-white"
                                  : "rounded-bl-sm border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                              }`}
                            >
                              {/* Attachments inside chat bubble */}
                              {attachments.length > 0 && (
                                <div className="mb-2 space-y-2">
                                  {attachments.map((att) =>
                                    att.kind === "image" ? (
                                      <button
                                        key={att.id}
                                        type="button"
                                        onClick={() => setLightboxImage(att)}
                                        className="block overflow-hidden rounded-xl border border-white/15 text-left"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={att.dataUrl}
                                          alt={att.name}
                                          className="max-h-60 w-full rounded-xl object-cover transition hover:opacity-95"
                                        />
                                      </button>
                                    ) : (
                                      <a
                                        key={att.id}
                                        href={att.dataUrl}
                                        download={att.name}
                                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                                          mine
                                            ? "border-white/25 bg-white/12 text-white hover:bg-white/20"
                                            : "border-[var(--line)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--primary)]/50"
                                        }`}
                                      >
                                        <FileText size={18} className="shrink-0" />
                                        <div className="min-w-0 flex-1">
                                          <p className="truncate font-semibold">{att.name}</p>
                                          <p className={`text-[0.68rem] ${mine ? "text-white/75" : "text-[var(--muted)]"}`}>
                                            {formatBytes(att.size)}
                                          </p>
                                        </div>
                                        <Download size={14} className="shrink-0 opacity-80" />
                                      </a>
                                    ),
                                  )}
                                </div>
                              )}

                              {msg.body.trim() && (
                                <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.body}</p>
                              )}

                              <div className={`mt-1 flex items-center justify-end gap-1 text-[0.65rem] ${mine ? "text-white/80" : "text-[var(--muted)]"}`}>
                                <span>{formatClock(msg.at) || ago(msg.at)}</span>
                                {mine && (msg.read ? <CheckCheck size={13} className="text-sky-200" /> : <Check size={13} />)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* Pending Attachment Preview Strip */}
                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
                    {pendingAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                      >
                        {att.kind === "image" ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={att.dataUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                        ) : (
                          <FileText size={16} className="text-[var(--primary)]" />
                        )}
                        <div className="max-w-[140px]">
                          <p className="truncate font-semibold">{att.name}</p>
                          <p className="text-[0.65rem] text-[var(--muted)]">{formatBytes(att.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                          aria-label={`Remove ${att.name}`}
                          className="rounded-full p-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* WhatsApp-style Bottom Composer */}
                <form
                  className="flex items-end gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-3.5 py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={ACCEPT_FILES}
                    className="hidden"
                    onChange={(e) => {
                      handleAttachFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={imageInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      handleAttachFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    title="Attach document or file"
                    aria-label="Attach document or file"
                    onClick={() => fileInputRef.current?.click()}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    <Paperclip size={17} />
                  </button>
                  <button
                    type="button"
                    title="Attach photo or image"
                    aria-label="Attach photo or image"
                    onClick={() => imageInputRef.current?.click()}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    <ImageIcon size={17} />
                  </button>

                  <textarea
                    rows={1}
                    className="field max-h-28 min-h-[42px] flex-1 resize-none !rounded-2xl !py-2.5 text-sm"
                    placeholder={
                      activeContact
                        ? `Message ${activeContact.contact.displayName}… (Enter to send)`
                        : "Type a message or attach photos & documents…"
                    }
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                  />

                  <button
                    type="submit"
                    disabled={pending || (!body.trim() && pendingAttachments.length === 0)}
                    aria-label="Send message"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-45"
                  >
                    <Send size={17} />
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {/* Full-size Image Preview Lightbox */}
      {lightboxImage && (
        <Modal title={lightboxImage.name} wide onClose={() => setLightboxImage(null)}>
          <div className="space-y-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImage.dataUrl}
              alt={lightboxImage.name}
              className="mx-auto max-h-[70vh] rounded-2xl object-contain"
            />
            <div className="flex justify-center gap-2">
              <a href={lightboxImage.dataUrl} download={lightboxImage.name} className="btn slim">
                <Download size={14} /> Download Image
              </a>
              <button type="button" className="btn ghost slim" onClick={() => setLightboxImage(null)}>
                {tx("Close")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
