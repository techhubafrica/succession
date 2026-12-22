"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCheck, MailOpen, MessageSquare, Search, Send, Shield, Trash2, Users, X } from "lucide-react";
import {
  deleteEntriesAction,
  deleteEntryAction,
  markAllMessagesReadAction,
  markMessagesReadAction,
  sendMessageAction,
} from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { Face, LineTabs, Modal, PageHead, ago } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { messageRecipients, type MessageAudience } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";
import type { DirectMessage } from "@/lib/types";

const AUDIENCES: { id: MessageAudience; label: string }[] = [
  { id: "team", label: "ui.team" },
  { id: "regional_director", label: "ui.regionalDirectors" },
  { id: "branch_manager", label: "ui.branchManagers" },
  { id: "supervisor", label: "ui.supervisors" },
  { id: "employee", label: "ui.allEmployees" },
];

export function MessagesScreen() {
  const { data, setData, user, copy, tx, orgName } = useWorkspace();
  const isAdmin = user.role === "institution_admin" || user.role === "hr";
  const [viewMode, setViewMode] = useState<"threads" | "admin">("threads");
  const [audience, setAudience] = useState<MessageAudience>("team");
  const [peerId, setPeerId] = useState("");
  const [pickedRecipientIds, setPickedRecipientIds] = useState<string[]>([]);
  const [recipientQuery, setRecipientQuery] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [sentNote, setSentNote] = useState("");
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMessage, setOpenMessage] = useState<DirectMessage | null>(null);

  const allReachable = useMemo(() => messageRecipients(data, user, "team"), [data, user]);
  const recipients = useMemo(() => messageRecipients(data, user, audience), [audience, data, user]);
  const filteredRecipients = useMemo(() => {
    const q = recipientQuery.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter((row) =>
      `${row.displayName} ${row.username} ${row.email} ${row.role} ${row.unitName ?? ""} ${row.jobTitle ?? ""}`.toLowerCase().includes(q),
    );
  }, [recipientQuery, recipients]);

  const messages = useMemo(() => data.messages ?? [], [data.messages]);
  const totalUnread = messages.filter((m) => m.toUserId === user.id && !m.read).length;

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

  useEffect(() => {
    if (!peerId) return;
    const unread = messages.some((message) => message.toUserId === user.id && message.fromUserId === peerId && !message.read);
    if (!unread) return;
    void markMessagesReadAction(peerId).then((result) => {
      if (result.ok && result.snapshot) setData(result.snapshot);
    });
  }, [messages, peerId, setData, user.id]);

  const thread = useMemo(
    () =>
      messages
        .filter((message) => {
          if (!peerId) return false;
          return (
            (message.fromUserId === user.id && message.toUserId === peerId) ||
            (message.fromUserId === peerId && message.toUserId === user.id)
          );
        })
        .slice()
        .reverse(),
    [messages, peerId, user.id],
  );

  const activeList = viewMode === "admin" && isAdmin ? messages : thread;
  const activeIds = useMemo(() => activeList.map((m) => m.id), [activeList]);
  const validSelected = useMemo(() => selectedIds.filter((id) => activeIds.includes(id)), [selectedIds, activeIds]);
  const validPickedRecipients = useMemo(
    () => pickedRecipientIds.filter((id) => allReachable.some((u) => u.id === id)),
    [allReachable, pickedRecipientIds],
  );

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAll() {
    if (validSelected.length === activeIds.length) setSelectedIds([]);
    else setSelectedIds(activeIds);
  }

  function toggleRecipient(id: string) {
    setPickedRecipientIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAllVisibleRecipients() {
    const ids = filteredRecipients.map((r) => r.id);
    const allOn = ids.length > 0 && ids.every((id) => validPickedRecipients.includes(id));
    if (allOn) {
      setPickedRecipientIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setPickedRecipientIds((prev) => [...new Set([...prev, ...ids])]);
    }
  }

  async function handleBulkDelete() {
    if (!validSelected.length) return;
    if (!window.confirm(`Delete ${validSelected.length} selected message${validSelected.length === 1 ? "" : "s"}?`)) return;
    setDeleting(true);
    setError("");
    const result = await deleteEntriesAction("message", validSelected);
    setDeleting(false);
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not delete selected messages.");
    } else {
      setData(result.snapshot);
      setSelectedIds([]);
    }
  }

  async function handleSingleDelete(id: string) {
    setError("");
    const result = await deleteEntryAction("message", id);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not delete message.");
    else {
      setData(result.snapshot);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      if (openMessage?.id === id) setOpenMessage(null);
    }
  }

  async function handleMarkAllRead() {
    setError("");
    const result = await markAllMessagesReadAction();
    if (result.ok && result.snapshot) setData(result.snapshot);
  }

  async function send(options: { toUserIds?: string[]; broadcast?: boolean }) {
    setPending(true);
    setError("");
    setSentNote("");
    const targetIds = options.broadcast ? undefined : options.toUserIds;
    const result = await sendMessageAction({
      audience,
      body,
      toUserIds: targetIds,
    });
    setPending(false);
    if (!result.ok || !result.snapshot) {
      setError(result.error ?? "Could not send.");
    } else {
      setData(result.snapshot);
      setBody("");
      const count = "sentCount" in result && result.sentCount ? result.sentCount : (targetIds?.length ?? recipients.length);
      setSentNote(`Message sent to ${count} recipient${count === 1 ? "" : "s"}.`);
      if (targetIds && targetIds.length === 1) {
        setPeerId(targetIds[0]);
      }
    }
  }

  const userName = (id: string) => {
    const foundUser = data.users.find((row) => row.id === id);
    if (foundUser) return foundUser.displayName;
    if (id.startsWith("person:")) {
      const pid = id.slice("person:".length);
      const person = data.people.find((p) => p.id === pid);
      if (person) return `${person.firstName} ${person.lastName}`.trim();
    }
    return "Unknown";
  };

  const effectiveTargetIds = validPickedRecipients.length > 0 ? validPickedRecipients : (peerId ? [peerId] : []);
  const allVisiblePicked =
    filteredRecipients.length > 0 && filteredRecipients.every((r) => validPickedRecipients.includes(r.id));

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<MessageSquare size={22} />}
        title={copy("ui.messagesTitle")}
        subtitle={copy("ui.messagesLead")}
        actions={(
          <>
            <ExportMenu
              getData={() => ({
                filename: `${orgName}-messages`,
                sheetName: "Messages",
                headers: ["Date", "From", "To", "Status", "Message"],
                rows: (viewMode === "admin" && isAdmin ? messages : (thread.length ? thread : messages.filter((m) => m.fromUserId === user.id || m.toUserId === user.id))).map((m) => [
                  m.at,
                  userName(m.fromUserId),
                  userName(m.toUserId),
                  m.read ? "Read" : "Unread",
                  m.body,
                ]),
              })}
            />
            <button
              type="button"
              className="btn ghost slim"
              disabled={totalUnread === 0}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck size={14} /> {tx("Mark all as read")}{totalUnread > 0 ? ` (${totalUnread})` : ""}
            </button>
            {isAdmin && (
              <button
                type="button"
                className={viewMode === "admin" ? "btn slim" : "btn ghost slim"}
                onClick={() => {
                  setViewMode((v) => (v === "admin" ? "threads" : "admin"));
                  setSelectedIds([]);
                }}
              >
                <Shield size={14} /> {viewMode === "admin" ? tx("Back to threads") : `Manage all (${messages.length})`}
              </button>
            )}
          </>
        )}
      />

      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {sentNote && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2.5 text-sm font-medium text-[var(--success)]" role="status">{sentNote}</p>}

      {viewMode === "admin" && isAdmin ? (
        <section className="panel">
          <div className="panel-head">
            <h2>All Organisation Messages</h2>
            <span className="text-xs text-[var(--muted)]">Admin moderation: delete single or multiple messages</span>
          </div>
          <BulkActionBar
            selectedCount={validSelected.length}
            totalCount={messages.length}
            allSelected={messages.length > 0 && validSelected.length === messages.length}
            onToggleAll={toggleAll}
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
                      onChange={() => toggleOne(msg.id)}
                      aria-label={`Select message from ${userName(msg.fromUserId)}`}
                    />
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setOpenMessage(msg)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{userName(msg.fromUserId)}</span>
                        <span className="text-xs text-[var(--muted)]">→ {userName(msg.toUserId)}</span>
                        <span className={`pill ${msg.read ? "muted" : "ok"}`}>{msg.read ? tx("Read") : tx("Unread")}</span>
                        <span className="ml-auto text-xs text-[var(--muted)]">{ago(msg.at)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[var(--muted)]">{msg.body}</p>
                    </button>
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
        <>
          <LineTabs
            value={audience}
            onChange={(v) => setAudience(v as MessageAudience)}
            tabs={AUDIENCES.map((item) => ({ id: item.id, label: copy(item.label) }))}
          />
          <div className="message-grid">
            <aside className="glass p-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                  {copy("ui.recipients")} · {filteredRecipients.length}
                </p>
                {filteredRecipients.length > 0 && (
                  <button
                    type="button"
                    className="text-xs font-semibold text-[var(--primary)] hover:underline"
                    onClick={toggleAllVisibleRecipients}
                  >
                    {allVisiblePicked ? tx("Deselect all") : tx("Select recipients")}
                  </button>
                )}
              </div>
              <label className="icon-field mt-2 block">
                <Search size={14} />
                <input
                  className="field !py-1.5 !text-xs"
                  placeholder={tx("Search people...")}
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  aria-label="Filter recipients"
                />
              </label>
              <p className="mt-1.5 px-1 text-[0.7rem] text-[var(--muted)]">
                Check one or multiple people to message them directly, or click a name to open their thread.
              </p>
              <div className="mt-2 max-h-[24rem] space-y-1 overflow-auto">
                {filteredRecipients.map((row) => {
                  const unread = messages.filter((message) => message.fromUserId === row.id && message.toUserId === user.id && !message.read).length;
                  const checked = validPickedRecipients.includes(row.id);
                  return (
                    <div
                      key={row.id}
                      className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm transition ${
                        peerId === row.id
                          ? "bg-[color-mix(in_oklab,var(--primary)_14%,transparent)]"
                          : checked
                            ? "bg-[color-mix(in_oklab,var(--primary)_8%,transparent)]"
                            : "hover:bg-[color-mix(in_oklab,var(--ink)_4%,transparent)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                        checked={checked}
                        onChange={() => toggleRecipient(row.id)}
                        aria-label={`Select ${row.displayName} as recipient`}
                      />
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        onClick={() => {
                          setPeerId(row.id);
                          setSelectedIds([]);
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Face name={row.displayName} src={row.avatarDataUrl} size={30} />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate font-medium">{row.displayName}</span>
                              {row.pendingInvite && (
                                <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[0.6rem] font-bold text-amber-700 dark:text-amber-300">
                                  Imported
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-[0.7rem] text-[var(--muted)]">
                              {row.jobTitle || row.role.replaceAll("_", " ")}{row.unitName ? ` · ${row.unitName}` : ""}
                            </span>
                          </span>
                        </span>
                        {unread > 0 && <span className="badge shrink-0">{unread}</span>}
                      </button>
                    </div>
                  );
                })}
                {filteredRecipients.length === 0 && <p className="px-2 py-3 text-sm text-[var(--muted)]">{copy("ui.emptyThread")}</p>}
              </div>
            </aside>
            <section className="glass flex min-h-[24rem] flex-col p-4">
              {validPickedRecipients.length > 0 && (
                <div className="mb-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
                      <Users size={13} />
                      {tx(`${validPickedRecipients.length} selected`)}
                    </span>
                    <button
                      type="button"
                      className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                      onClick={() => setPickedRecipientIds([])}
                    >
                      {tx("Clear")}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {validPickedRecipients.map((id) => (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium"
                      >
                        {userName(id)}
                        <button
                          type="button"
                          aria-label={`Remove ${userName(id)}`}
                          onClick={() => toggleRecipient(id)}
                          className="text-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {peerId && thread.length > 0 && (
                <BulkActionBar
                  selectedCount={validSelected.length}
                  totalCount={thread.length}
                  allSelected={thread.length > 0 && validSelected.length === thread.length}
                  onToggleAll={toggleAll}
                  onClear={() => setSelectedIds([])}
                  onDelete={() => void handleBulkDelete()}
                  deleting={deleting}
                />
              )}
              <div className="flex-1 space-y-2">
                {peerId && thread.length === 0 && <p className="text-sm text-[var(--muted)]">{copy("ui.emptyThread")}</p>}
                {!peerId && validPickedRecipients.length === 0 && (
                  <p className="text-sm text-[var(--muted)]">
                    Select one person to view a conversation, check multiple people to send a direct group message, or broadcast to everyone in the group below.
                  </p>
                )}
                {thread.map((message) => {
                  const mine = message.fromUserId === user.id;
                  const checked = validSelected.includes(message.id);
                  return (
                    <motion.article
                      key={message.id}
                      className={mine ? "bubble mine" : "bubble theirs"}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                          checked={checked}
                          onChange={() => toggleOne(message.id)}
                          aria-label="Select message"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.body}</p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-[0.7rem] opacity-80">
                            <span>
                              {mine ? copy("ui.you") : userName(message.fromUserId)} · {ago(message.at)}
                            </span>
                            <div className="flex items-center gap-3">
                              <button type="button" className="underline" onClick={() => setOpenMessage(message)}>
                                {tx("Open")}
                              </button>
                              <button type="button" className="underline" onClick={() => void handleSingleDelete(message.id)}>
                                {copy("ui.delete")}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
              <form
                className="mt-4 grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (effectiveTargetIds.length > 0) {
                    void send({ toUserIds: effectiveTargetIds });
                  }
                }}
              >
                <textarea
                  className="field min-h-24"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder={copy("ui.messagePlaceholder")}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn"
                    type="submit"
                    disabled={pending || effectiveTargetIds.length === 0 || body.trim().length < 2}
                  >
                    {pending
                      ? "…"
                      : validPickedRecipients.length > 1
                        ? tx(`Send to ${validPickedRecipients.length} selected`)
                        : effectiveTargetIds.length === 1
                          ? `${copy("ui.send")} (${userName(effectiveTargetIds[0])})`
                          : copy("ui.send")}
                    <Send size={14} />
                  </button>
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={pending || recipients.length === 0 || body.trim().length < 2}
                    onClick={() => void send({ broadcast: true })}
                  >
                    {copy("ui.broadcast")} ({recipients.length})
                  </button>
                </div>
              </form>
            </section>
          </div>
        </>
      )}

      {openMessage && (
        <Modal title="Message Details" onClose={() => setOpenMessage(null)}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5 text-sm">
              <div>
                <p className="font-semibold">
                  {userName(openMessage.fromUserId)} → {userName(openMessage.toUserId)}
                </p>
                <p className="text-xs text-[var(--muted)]">{ago(openMessage.at)}</p>
              </div>
              <span className={`pill ${openMessage.read ? "muted" : "ok"}`}>
                <MailOpen size={12} className="mr-1 inline" />
                {openMessage.read ? tx("Read") : tx("Unread")}
              </span>
            </div>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm leading-relaxed whitespace-pre-wrap">
              {openMessage.body}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn ghost slim"
                style={{ color: "var(--danger, #dc2626)" }}
                onClick={() => void handleSingleDelete(openMessage.id)}
              >
                <Trash2 size={14} /> {tx("Delete")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
