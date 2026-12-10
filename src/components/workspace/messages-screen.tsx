"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Send } from "lucide-react";
import { deleteEntryAction, markMessagesReadAction, sendMessageAction } from "@/lib/actions";
import { messageRecipients, type MessageAudience } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";

const AUDIENCES: { id: MessageAudience; label: string }[] = [
  { id: "team", label: "ui.team" },
  { id: "regional_director", label: "ui.regionalDirectors" },
  { id: "branch_manager", label: "ui.branchManagers" },
  { id: "supervisor", label: "ui.supervisors" },
  { id: "employee", label: "ui.allEmployees" },
];

export function MessagesScreen() {
  const { data, setData, user, copy } = useWorkspace();
  const [audience, setAudience] = useState<MessageAudience>("team");
  const [peerId, setPeerId] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const recipients = useMemo(() => messageRecipients(data, user, audience), [audience, data, user]);
  const messages = data.messages ?? [];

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

  const thread = messages
    .filter((message) => {
      if (!peerId) return false;
      return (message.fromUserId === user.id && message.toUserId === peerId) || (message.fromUserId === peerId && message.toUserId === user.id);
    })
    .slice()
    .reverse();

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

  return (
    <div className="console-page studio-page">
      <header className="room-hero">
        <p className="kicker">{copy("app.messages")}</p>
        <h1 className="display text-4xl md:text-5xl">{copy("ui.messagesTitle")}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">{copy("ui.messagesLead")}</p>
      </header>
      <div className="tab-row" role="tablist">
        {AUDIENCES.map((item) => (
          <button key={item.id} type="button" className={audience === item.id ? "tab on" : "tab"} onClick={() => setAudience(item.id)}>{copy(item.label)}</button>
        ))}
      </div>
      <div className="message-grid">
        <aside className="glass p-3">
          <p className="px-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">{copy("ui.recipients")} · {recipients.length}</p>
          <div className="mt-2 space-y-1">
            {recipients.map((row) => {
              const unread = messages.filter((message) => message.fromUserId === row.id && message.toUserId === user.id && !message.read).length;
              return (
                <button key={row.id} type="button" className={peerId === row.id ? "row-link w-full bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] text-sm" : "row-link w-full text-sm"} onClick={() => setPeerId(row.id)}>
                  <span className="min-w-0 truncate">{row.displayName}</span>
                  {unread > 0 && <span className="badge">{unread}</span>}
                </button>
              );
            })}
            {recipients.length === 0 && <p className="px-2 py-3 text-sm text-[var(--muted)]">{copy("ui.emptyThread")}</p>}
          </div>
        </aside>
        <section className="glass flex min-h-[24rem] flex-col p-4">
          <div className="flex-1 space-y-2">
            {peerId && thread.length === 0 && <p className="text-sm text-[var(--muted)]">{copy("ui.emptyThread")}</p>}
            {!peerId && <p className="text-sm text-[var(--muted)]">{copy("ui.chooseRecipient")}</p>}
            {thread.map((message) => {
              const mine = message.fromUserId === user.id;
              return (
                <motion.article key={message.id} className={mine ? "bubble mine" : "bubble theirs"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                  <p className="text-sm leading-relaxed">{message.body}</p>
                  <div className="mt-2 flex items-center justify-between gap-3 text-[0.68rem] opacity-80">
                    <span>{mine ? copy("ui.you") : data.users.find((row) => row.id === message.fromUserId)?.displayName}</span>
                    <button type="button" className="underline" onClick={async () => {
                      const result = await deleteEntryAction("message", message.id);
                      if (result.ok && result.snapshot) setData(result.snapshot);
                    }}>{copy("ui.delete")}</button>
                  </div>
                </motion.article>
              );
            })}
          </div>
          <form className="mt-4 grid gap-2" onSubmit={(event) => { event.preventDefault(); void send(peerId || undefined); }}>
            <textarea className="field min-h-24" value={body} onChange={(event) => setBody(event.target.value)} placeholder={copy("ui.messagePlaceholder")} />
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button className="btn" type="submit" disabled={pending || !peerId}>{pending ? "…" : copy("ui.send")} <Send size={14} /></button>
              <button className="btn ghost" type="button" disabled={pending || recipients.length === 0} onClick={() => void send(undefined)}>{copy("ui.broadcast")}</button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
