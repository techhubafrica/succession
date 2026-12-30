"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  Lock,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Sparkles,
  SquarePen,
  X,
} from "lucide-react";
import type { AiChatTurn, AiLink, AiReply } from "@/lib/ai-engine";

export type AssistantResponse = string | AiReply;

type ThreadItem = {
  id: string;
  role: "you" | "ai";
  text: string;
  at: string;
  topic?: string;
  confidentialityGuard?: boolean;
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

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function initialsFrom(name?: string): string {
  const parts = String(name || "You")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderInlineMarkdown(text: string) {
  // Renders **bold**, `code`, and *italic* cleanly without raw HTML injection
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-md border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_70%,var(--surface))] px-1.5 py-0.5 font-mono text-[0.76rem] text-[var(--primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-[var(--muted)]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function FormattedAiText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[0.85rem] leading-[1.6] text-[var(--ink)]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        const bulletMatch = trimmed.match(/^(?:•|-|–)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span
                className="mt-[0.52rem] h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: "var(--primary)" }}
              />
              <span className="min-w-0 flex-1">{renderInlineMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-0.5 inline-flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/14 px-1 text-[0.65rem] font-bold text-[var(--primary)]">
                {numMatch[1]}
              </span>
              <span className="min-w-0 flex-1">{renderInlineMarkdown(numMatch[2])}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="break-words">
            {renderInlineMarkdown(trimmed)}
          </p>
        );
      })}
    </div>
  );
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
  scopeBadge,
  userName,
  expanded,
  onToggleExpand,
}: {
  title: string;
  kicker: string;
  hint: string;
  prompts: string[];
  reply: (question: string, history: AiChatTurn[]) => AssistantResponse;
  onClose?: () => void;
  kick?: string;
  contextBadge?: string;
  scopeBadge?: string;
  userName?: string;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  const [q, setQ] = useState("");
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [thinking, setThinking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const seenKickRef = useRef<string | undefined>(undefined);
  const replyRef = useRef(reply);
  replyRef.current = reply;
  const threadEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const thinkingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (thinkingTimerRef.current) window.clearTimeout(thinkingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!kick || kick === seenKickRef.current) return;
    seenKickRef.current = kick;
    const parts = kick.split(":");
    const question = parts.length >= 3 ? parts.slice(2).join(":") : kick;
    if (!question.trim()) return;
    const answer = normalizeReply(replyRef.current(question, []));
    const stamp = Date.now();
    const at = nowTimeLabel();
    setThread([
      { id: `u-${stamp}`, role: "you", text: question, at },
      {
        id: `a-${stamp}`,
        role: "ai",
        text: answer.text,
        at,
        topic: answer.topic,
        confidentialityGuard: answer.confidentialityGuard,
        links: answer.links,
        followUps: answer.followUps,
      },
    ]);
  }, [kick]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread.length, thinking]);

  function autoResizeInput(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || thinking) return;
    setQ("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    const stamp = Date.now();
    const at = nowTimeLabel();
    const historySnapshot: AiChatTurn[] = thread.slice(-12).map((item) => ({
      role: item.role,
      text: item.text,
      topic: item.topic,
    }));

    setThread((current) => [
      ...current,
      { id: `u-${stamp}`, role: "you" as const, text: question, at },
    ].slice(-30));
    setThinking(true);

    if (thinkingTimerRef.current) window.clearTimeout(thinkingTimerRef.current);
    thinkingTimerRef.current = window.setTimeout(() => {
      const answer = normalizeReply(replyRef.current(question, historySnapshot));
      setThread((current) => [
        ...current,
        {
          id: `a-${Date.now()}`,
          role: "ai" as const,
          text: answer.text,
          at: nowTimeLabel(),
          topic: answer.topic,
          confidentialityGuard: answer.confidentialityGuard,
          links: answer.links,
          followUps: answer.followUps,
        },
      ].slice(-30));
      setThinking(false);
    }, 240);
  }

  async function copyReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text.replace(/\*\*/g, ""));
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  const lastAi = [...thread].reverse().find((item) => item.role === "ai");
  const activePrompts = lastAi?.followUps?.length ? lastAi.followUps : prompts;
  const firstName = String(userName || "").trim().split(/\s+/)[0];
  const userInitials = initialsFrom(userName);

  return (
    <div className="assistant flex h-full flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
      {/* Premium Header */}
      <div
        className="relative flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3.5"
        style={{
          background:
            "linear-gradient(135deg, color-mix(in oklab, var(--primary) 10%, var(--surface)), color-mix(in oklab, var(--accent) 7%, var(--surface)))",
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative shrink-0">
            <span
              className="grid h-10 w-10 place-items-center rounded-2xl text-white shadow-md ring-2 ring-white/25"
              style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
            >
              <Sparkles size={18} />
            </span>
            <span
              className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface)] bg-emerald-500"
              title="THA Assistant Online"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.14em] text-[var(--primary)]">
                {kicker}
              </p>
              {contextBadge && (
                <span className="rounded-full border border-[var(--primary)]/20 bg-[var(--surface)]/80 px-2 py-0.5 text-[0.64rem] font-semibold text-[var(--ink)]">
                  {contextBadge}
                </span>
              )}
            </div>
            <p className="truncate text-sm font-bold leading-snug text-[var(--ink)]">{title}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {thread.length > 0 && (
            <button
              type="button"
              className="icon-btn grid h-8 w-8"
              aria-label="New chat"
              title="Start new chat"
              onClick={() => {
                setThread([]);
                setThinking(false);
              }}
            >
              <SquarePen size={14} />
            </button>
          )}
          {onToggleExpand && (
            <button
              type="button"
              className="icon-btn hidden h-8 w-8 sm:grid"
              aria-label={expanded ? "Compact chat view" : "Expand chat view"}
              title={expanded ? "Compact view" : "Expand view"}
              onClick={onToggleExpand}
            >
              {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
          {onClose && (
            <button type="button" className="icon-btn grid h-8 w-8" aria-label="Close assistant" onClick={onClose}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Strict Confidentiality Scope Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/80 bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-4 py-1.5 text-[0.69rem] text-[var(--muted)]">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
          <Lock size={11} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate">
            {scopeBadge || "Private to this dashboard · Cross-tenant isolated"}
          </span>
        </span>
        <span className="hidden shrink-0 items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 sm:inline-flex">
          <ShieldCheck size={11} /> Confidential
        </span>
      </div>

      {/* Scrollable ChatGPT-Style Conversation Stream */}
      <div
        className={`flex-1 space-y-4 overflow-y-auto px-4 py-4 ${
          expanded ? "max-h-[58dvh] min-h-[22rem]" : "max-h-[24rem] min-h-[16rem]"
        }`}
      >
        {thread.length === 0 ? (
          <div className="flex flex-col items-center px-1 py-3 text-center">
            <span
              className="grid h-12 w-12 place-items-center rounded-2xl text-white shadow-lg"
              style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
            >
              <Sparkles size={21} />
            </span>
            <h3 className="mt-3 text-base font-bold tracking-tight text-[var(--ink)]">
              {firstName ? `Hey ${firstName}, how can I help today?` : "How can I help you today?"}
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--muted)]">{hint}</p>

            {/* Starter Prompt Cards (2-column grid like ChatGPT) */}
            <div className="mt-4 grid w-full gap-2 text-left sm:grid-cols-2">
              {prompts.slice(0, 4).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => ask(prompt)}
                  className="group flex items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--ink)] transition hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:bg-[var(--surface)] hover:shadow-sm"
                >
                  <span className="line-clamp-2 leading-snug">{prompt}</span>
                  <ArrowUpRight
                    size={13}
                    className="shrink-0 text-[var(--muted)] transition group-hover:text-[var(--primary)]"
                  />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {thread.map((line) => (
              <motion.div
                key={line.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={line.role === "you" ? "flex items-end justify-end gap-2" : "flex items-start gap-2.5"}
              >
                {line.role === "ai" && (
                  <span
                    className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl text-white shadow-xs"
                    style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                  >
                    <Sparkles size={13} />
                  </span>
                )}

                {line.role === "you" ? (
                  <div className="flex max-w-[82%] items-end gap-2">
                    <div
                      className="rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[0.85rem] leading-relaxed text-white shadow-sm"
                      style={{ background: "linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 82%, black))" }}
                    >
                      <p className="whitespace-pre-wrap break-words">{line.text}</p>
                    </div>
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--bg)] text-[0.65rem] font-bold text-[var(--ink)]"
                      title={userName || "You"}
                    >
                      {userInitials}
                    </span>
                  </div>
                ) : (
                  <div className="group min-w-0 max-w-[88%] flex-1 space-y-2 rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_52%,var(--surface))] px-3.5 py-3 shadow-2xs">
                    {line.confidentialityGuard && (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[0.65rem] font-bold text-emerald-700 dark:text-emerald-300">
                        <Lock size={10} /> Confidentiality Protected
                      </div>
                    )}

                    <FormattedAiText text={line.text} />

                    {line.links && line.links.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)]/80 pt-2">
                        {line.links.map((link) => (
                          <Link
                            key={link.href + link.label}
                            href={link.href}
                            onClick={onClose}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.72rem] font-semibold text-[var(--primary)] shadow-2xs transition hover:border-[var(--primary)]"
                          >
                            {link.label}
                            <ArrowUpRight size={11} />
                          </Link>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[0.65rem] text-[var(--muted)]">
                      <span>THA Assistant · {line.at}</span>
                      <button
                        type="button"
                        onClick={() => void copyReply(line.id, line.text)}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                        title="Copy response"
                      >
                        {copiedId === line.id ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                        <span>{copiedId === line.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            ))}

            {thinking && (
              <motion.div
                key="thinking"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2.5"
              >
                <span
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-xl text-white"
                  style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                >
                  <Sparkles size={13} />
                </span>
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_52%,var(--surface))] px-3.5 py-2.5">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)] [animation-delay:-0.25s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)] [animation-delay:-0.12s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)]" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
        <div ref={threadEndRef} />
      </div>

      {/* Smart Follow-Up Chips (shown once conversation starts) */}
      {thread.length > 0 && activePrompts.length > 0 && (
        <div className="flex flex-nowrap gap-1.5 overflow-x-auto border-t border-[var(--line)]/60 bg-[color-mix(in_oklab,var(--bg)_30%,var(--surface))] px-3.5 py-2 sm:flex-wrap">
          {activePrompts.slice(0, 4).map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={thinking}
              className="shrink-0 whitespace-nowrap rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.71rem] font-medium text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
              onClick={() => ask(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Modern ChatGPT-Style Multi-Line Composer */}
      <form
        className="border-t border-[var(--line)] bg-[var(--surface)] px-3.5 pb-3 pt-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          ask(q);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-2 shadow-inner transition focus-within:border-[var(--primary)] focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--primary)]/15">
          <textarea
            ref={textareaRef}
            rows={1}
            className="max-h-[120px] min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
            value={q}
            placeholder="Message THA Assistant… (say hi or ask about this dashboard)"
            aria-label={title}
            onChange={(event) => {
              setQ(event.target.value);
              autoResizeInput(event.target);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                ask(q);
              }
            }}
          />
          <button
            type="submit"
            disabled={!q.trim() || thinking}
            aria-label="Send message"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-35"
            style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
          >
            <ArrowUp size={16} strokeWidth={2.4} />
          </button>
        </div>
        <p className="mt-1.5 text-center text-[0.64rem] text-[var(--muted)]">
          Confidential to your dashboard · Press Enter to send · Humans approve every decision
        </p>
      </form>
    </div>
  );
}
