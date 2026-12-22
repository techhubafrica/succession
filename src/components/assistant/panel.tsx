"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, RotateCcw, Send, Sparkles, X } from "lucide-react";
import type { AiLink, AiReply } from "@/lib/ai-engine";

export type AssistantResponse = string | AiReply;

type ThreadItem = {
  id: string;
  role: "you" | "ai";
  text: string;
  links?: AiLink[];
  followUps?: string[];
};

export function openAegisAssistant(prompt?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("aegis:open-ai", { detail: { prompt } }));
}

function normalizeReply(raw: AssistantResponse): AiReply {
  return typeof raw === "string" ? { text: raw } : raw;
}

export function AssistantPanel({
  title,
  kicker,
  hint,
  prompts,
  reply,
  onClose,
  kick,
  contextBadge,
}: {
  title: string;
  kicker: string;
  hint: string;
  prompts: string[];
  reply: (question: string) => AssistantResponse;
  onClose?: () => void;
  kick?: string;
  contextBadge?: string;
}) {
  const [q, setQ] = useState("");
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const seenKickRef = useRef<string | undefined>(undefined);
  const replyRef = useRef(reply);
  replyRef.current = reply;
  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!kick || kick === seenKickRef.current) return;
    seenKickRef.current = kick;
    const parts = kick.split(":");
    const question = parts.length >= 3 ? parts.slice(2).join(":") : kick;
    if (!question.trim()) return;
    const answer = normalizeReply(replyRef.current(question));
    const stamp = Date.now();
    setThread([
      { id: `u-${stamp}`, role: "you", text: question },
      { id: `a-${stamp}`, role: "ai", text: answer.text, links: answer.links, followUps: answer.followUps },
    ]);
  }, [kick]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread.length]);

  function ask(text: string) {
    const question = text.trim();
    if (!question) return;
    setQ("");
    const answer = normalizeReply(reply(question));
    const stamp = Date.now();
    const next: ThreadItem[] = [
      { id: `u-${stamp}`, role: "you", text: question },
      { id: `a-${stamp}`, role: "ai", text: answer.text, links: answer.links, followUps: answer.followUps },
    ];
    setThread((current) => [...current, ...next].slice(-20));
  }

  const lastAi = [...thread].reverse().find((item) => item.role === "ai");
  const activePrompts = lastAi?.followUps?.length ? lastAi.followUps : prompts;

  return (
    <div className="assistant flex flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_40%,var(--surface))] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white shadow-sm"
            style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
          >
            <Sparkles size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="kicker !m-0">{kicker}</p>
              {contextBadge && (
                <span className="rounded-full bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--primary)]">
                  {contextBadge}
                </span>
              )}
            </div>
            <p className="truncate font-semibold leading-tight">{title}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {thread.length > 0 && (
            <button
              type="button"
              className="icon-btn grid"
              aria-label="Clear conversation"
              title="Clear conversation"
              onClick={() => setThread([])}
            >
              <RotateCcw size={14} />
            </button>
          )}
          {onClose && (
            <button type="button" className="icon-btn grid" aria-label="Close assistant" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="assistant-thread max-h-[21rem] space-y-2.5 overflow-y-auto px-4 py-3">
        {thread.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-3.5 text-sm leading-relaxed text-[var(--muted)]">
            {hint}
          </div>
        )}
        {thread.map((line) => (
          <motion.div
            key={line.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className={line.role === "you" ? "bubble you whitespace-pre-line" : "bubble ai whitespace-pre-line"}
          >
            <p>{line.text}</p>
            {line.links && line.links.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-black/10 pt-2 dark:border-white/10">
                {line.links.map((link) => (
                  <Link
                    key={link.href + link.label}
                    href={link.href}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-[0.72rem] font-semibold text-[var(--primary)] shadow-xs transition hover:brightness-95"
                  >
                    {link.label}
                    <ArrowUpRight size={11} />
                  </Link>
                ))}
              </div>
            )}
          </motion.div>
        ))}
        <div ref={threadEndRef} />
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)]/60 px-4 pt-2.5">
        {activePrompts.slice(0, 4).map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="chip cursor-pointer text-xs transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
            onClick={() => ask(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="flex gap-2 px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask(q);
        }}
      >
        <input
          className="field"
          value={q}
          placeholder="Ask Aegis AI anything about this workspace…"
          aria-label={title}
          onChange={(event) => setQ(event.target.value)}
        />
        <button className="btn slim" type="submit" aria-label="Send">
          <Send size={15} />
        </button>
      </form>
    </div>
  );
}
