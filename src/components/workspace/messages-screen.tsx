"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CheckCheck, MailOpen, Send, Shield, Trash2 } from "lucide-react";
import {
  deleteEntriesAction,
  deleteEntryAction,
  markAllMessagesReadAction,
  markMessagesReadAction,
  sendMessageAction,
} from "@/lib/actions";
import { BulkActionBar } from "@/components/workspace/bulk-bar";
import { Modal, PageHead, ago } from "@/components/workspace/console";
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
  const { data, setData, user, copy } = useWorkspace();
  const isAdmin = user.role === "institution_admin" || user.role === "hr";
  const [viewMode, setViewMode] = useState<"threads" | "admin">("threads");
  const [audience, setAudience] = useState<MessageAudience>("team");
  const [peerId, setPeerId] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMessage, setOpenMessage] = useState<DirectMessage | null>(null);

  const recipients = useMemo(() => messageRecipients(data, user, audience), [audience, data, user]);
  const messages = useMemo(() => data.messages ?? [], [data.messages]);
  const totalUnread = messages.filter((m) => m.toUserId === user.id && !m.read).length;

  useEffect(() => {
    if (peerId && !recipients.some((row) => row.id === peerId)) setPeerId("");
  }, [peerId, recipients]);

  useEffect(() => {
    if (!peerId) return;
    const unread = messages.some((message) => message.toUserId === user.id && message.fromUserId === peerId && !message.read);
    if (!unread) return;
    void markMessagesReadAction(peerId).then((result) => {
      if (result.snapshot) setData(result.snapshot);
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

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleAll() {
    if (validSelected.length === activeIds.length) setSelectedIds([]);
    else setSelectedIds(activeIds);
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

  async function send(toUserId?: string) {
    setPending(true);
    setError("");
    const result = await sendMessageAction({ audience, body, toUserId });
    setPending(false);
    if (!result.ok || !result.snapshot) setError(result.error ?? "Could not send.");
    else {
      setData(result.snapshot);
      setBody("");
      if (toUserId) setPeerId(toUserId);
    }
  }

  const userName = (id: string) => data.users.find((row) => row.id === id)?.displayName ?? "Unknown";

  return (
    <div className="console-page studio-page">
      <PageHead
        title={copy("ui.messagesTitle")}
        subtitle={copy("ui.messagesLead")}
        actions={(
          <>
            <button
              type="button"
              className="btn ghost slim"
              disabled={totalUnread === 0}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck size={14} /> Mark all as read{totalUnread > 0 ? ` (${totalUnread})` : ""}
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
                <Shield size={14} /> {viewMode === "admin" ? "Back to threads" : `Manage all (${messages.length})`}
              </button>
            )}
          </>
        )}
      />

      {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}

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
                        <span className={`pill ${msg.read ? "muted" : "ok"}`}>{msg.read ? "Read" : "Unread"}</span>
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
          <div className="tab-row" role="tablist">
            {AUDIENCES.map((item) => (
              <button key={item.id} type="button" className={audience === item.id ? "tab on" : "tab"} onClick={() => setAudience(item.id)}>
                {copy(item.label)}
              </button>
            ))}
          </div>
          <div className="message-grid">
            <aside className="glass p-3">
              <p className="px-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                {copy("ui.recipients")} · {recipients.length}
              </p>
              <div className="mt-2 space-y-1">
                {recipients.map((row) => {
                  const unread = messages.filter((message) => message.fromUserId === row.id && message.toUserId === user.id && !message.read).length;
                  return (
                    <button
                      key={row.id}
                      type="button"
                      className={peerId === row.id ? "row-link w-full bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] text-sm" : "row-link w-full text-sm"}
                      onClick={() => {
                        setPeerId(row.id);
                        setSelectedIds([]);
                      }}
                    >
                      <span className="min-w-0 truncate">{row.displayName}</span>
                      {unread > 0 && <span className="badge">{unread}</span>}
                    </button>
                  );
                })}
                {recipients.length === 0 && <p className="px-2 py-3 text-sm text-[var(--muted)]">{copy("ui.emptyThread")}</p>}
              </div>
            </aside>
            <section className="glass flex min-h-[24rem] flex-col p-4">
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
                {!peerId && <p className="text-sm text-[var(--muted)]">{copy("ui.chooseRecipient")}</p>}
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
                                Open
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
                  void send(peerId || undefined);
                }}
              >
                <textarea
                  className="field min-h-24"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder={copy("ui.messagePlaceholder")}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="btn" type="submit" disabled={pending || !peerId}>
                    {pending ? "…" : copy("ui.send")} <Send size={14} />
                  </button>
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={pending || recipients.length === 0}
                    onClick={() => void send(undefined)}
                  >
                    {copy("ui.broadcast")}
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
                {openMessage.read ? "Read" : "Unread"}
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
                <Trash2 size={14} /> Delete message
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
