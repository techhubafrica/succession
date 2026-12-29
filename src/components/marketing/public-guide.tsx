"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  SquarePen,
  UserCheck,
  X,
} from "lucide-react";
import { FormattedAiText } from "@/components/assistant/panel";
import {
  answerPublicVisitor,
  buildWelcomeMessage,
  type PublicChatLink,
  type PublicChatMemory,
} from "@/lib/public-assistant";
import type { PublicContactInfo } from "@/lib/social";
import type { PublicBillingSummary } from "@/lib/payment-types";

type ThreadItem = {
  id: string;
  role: "you" | "ai";
  text: string;
  links?: PublicChatLink[];
  followUps?: string[];
  suggestTeamHandoff?: boolean;
};

export function PublicAskAegis({
  locale,
  kicker,
  title,
  contact,
  onClose,
}: {
  locale: string;
  kicker: string;
  title: string;
  contact: PublicContactInfo;
  onClose: () => void;
}) {
  const [billing, setBilling] = useState<PublicBillingSummary | null>(null);
  const [memory, setMemory] = useState<PublicChatMemory>({ turnCount: 0 });
  const [thread, setThread] = useState<ThreadItem[]>(() => {
    const welcome = buildWelcomeMessage(locale);
    return [
      {
        id: "welcome",
        role: "ai",
        text: welcome.text,
        followUps: welcome.followUps,
      },
    ];
  });
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showContactForm, setShowContactForm] = useState(false);

  // Visitor handoff form state
  const [visitorName, setVisitorName] = useState("");
  const [visitorEmail, setVisitorEmail] = useState("");
  const [visitorOrg, setVisitorOrg] = useState("");
  const [visitorNote, setVisitorNote] = useState("");
  const [sendingToTeam, setSendingToTeam] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sentToEmail, setSentToEmail] = useState("");

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/payments/public", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.ok) {
          setBilling({
            plans: Array.isArray(data.plans) ? data.plans : [],
            showPlansOnPublicSite: data.showPlansOnPublicSite !== false,
            fx: data.fx,
            providers: data.providers,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread.length, showContactForm]);

  function openTeamForm(prefillNote?: string) {
    setSendError("");
    if (memory.visitorName && !visitorName) setVisitorName(memory.visitorName);
    if (memory.visitorEmail && !visitorEmail) setVisitorEmail(memory.visitorEmail);
    if (prefillNote && !visitorNote) {
      setVisitorNote(prefillNote);
    } else if (!visitorNote) {
      const lastUserMsg = [...thread].reverse().find((m) => m.role === "you")?.text;
      if (lastUserMsg) setVisitorNote(lastUserMsg);
    }
    setShowContactForm(true);
  }

  function sendChat(rawText: string) {
    const question = rawText.trim();
    if (!question || thinking) return;
    setInput("");

    const lower = question.toLowerCase();
    const isHandoffShortcut =
      lower === "send this to the team" ||
      lower === "send to our team" ||
      lower === "talk to the team" ||
      lower === "parler à l'équipe";

    const stamp = Date.now();
    setThread((cur) => [...cur, { id: `u-${stamp}`, role: "you" as const, text: question }].slice(-24));
    setThinking(true);

    window.setTimeout(() => {
      const reply = answerPublicVisitor({ question, locale, memory, contact, billing });
      if (!isHandoffShortcut) {
        const nextMemory: PublicChatMemory = {
          visitorName: reply.detectedName || memory.visitorName,
          visitorEmail: reply.detectedEmail || memory.visitorEmail,
          turnCount: memory.turnCount + 1,
        };
        setMemory(nextMemory);
        if (reply.detectedName && !visitorName) setVisitorName(reply.detectedName);
        if (reply.detectedEmail && !visitorEmail) setVisitorEmail(reply.detectedEmail);
      }

      setThread((cur) => [
        ...cur,
        {
          id: `a-${Date.now()}`,
          role: "ai" as const,
          text: reply.text,
          links: reply.links,
          followUps: reply.followUps,
          suggestTeamHandoff: isHandoffShortcut ? true : reply.suggestTeamHandoff,
        },
      ].slice(-24));
      setThinking(false);
      if (isHandoffShortcut) openTeamForm();
    }, 220);
  }

  async function copyPublicReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text.replace(/\*\*/g, ""));
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  async function submitToTeam(event: React.FormEvent) {
    event.preventDefault();
    if (sendingToTeam) return;
    setSendingToTeam(true);
    setSendError("");
    try {
      const res = await fetch("/api/public/ask-aegis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          name: visitorName,
          email: visitorEmail,
          organisation: visitorOrg,
          message: visitorNote,
          pageUrl: typeof window !== "undefined" ? window.location.pathname : "/",
          transcript: thread.map((item) => ({ role: item.role, text: item.text })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setSendError(data?.error || "Could not send your message right now. Please try again.");
        return;
      }

      const confirmedEmail = visitorEmail.trim().toLowerCase();
      setSentToEmail(confirmedEmail);
      setMemory((prev) => ({
        ...prev,
        visitorName: visitorName.trim() || prev.visitorName,
        visitorEmail: confirmedEmail,
      }));
      setShowContactForm(false);
      setVisitorNote("");

      const stamp = Date.now();
      setThread((cur) => [
        ...cur,
        {
          id: `a-sent-${stamp}`,
          role: "ai",
          text: `Thank you, ${visitorName.trim()}! Your message and our conversation have been delivered to the TechHubAfrica team. We'll reply to you at ${confirmedEmail} shortly. Feel free to keep chatting here anytime!`,
          followUps: ["What does this platform do?", "Plans & pricing", "Create an account"],
          links: [{ label: "Create Account", href: "/register" }],
        },
      ]);
    } catch {
      setSendError("Could not reach our support service. Please try again.");
    } finally {
      setSendingToTeam(false);
    }
  }

  function resetChat() {
    const welcome = buildWelcomeMessage(locale);
    setThread([{ id: `welcome-${Date.now()}`, role: "ai", text: welcome.text, followUps: welcome.followUps }]);
    setMemory({ turnCount: 0 });
    setShowContactForm(false);
    setSendError("");
    setSentToEmail("");
  }

  const lastAi = [...thread].reverse().find((item) => item.role === "ai");
  const activePrompts = lastAi?.followUps?.length ? lastAi.followUps : ["What does this platform do?", "Plans & pricing", "Talk to the team"];

  return (
    <div className="assistant flex max-h-[80dvh] flex-col overflow-hidden bg-[var(--surface)] text-[var(--ink)]">
      {/* Premium Header */}
      <div
        className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3.5"
        style={{
          background:
            "linear-gradient(135deg, color-mix(in oklab, var(--primary) 10%, var(--surface)), color-mix(in oklab, var(--accent) 7%, var(--surface)))",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative shrink-0">
            <span
              className="grid h-10 w-10 place-items-center rounded-2xl text-white shadow-md ring-2 ring-white/25"
              style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
            >
              <Sparkles size={17} />
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface)] bg-emerald-500" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-[0.64rem] font-extrabold uppercase tracking-[0.14em] text-[var(--primary)]">{kicker}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-bold text-emerald-700 dark:text-emerald-300">
                Online
              </span>
            </div>
            <p className="truncate text-sm font-bold leading-snug">{title}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => (showContactForm ? setShowContactForm(false) : openTeamForm())}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[0.68rem] font-bold transition ${
              showContactForm
                ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                : "border-[var(--line)] bg-[var(--surface)] text-[var(--primary)] hover:border-[var(--primary)]/50"
            }`}
            title="Send a message with your email to our team"
          >
            <Mail size={12} />
            <span>{showContactForm ? "Chat" : "Email team"}</span>
          </button>
          <button
            type="button"
            className="icon-btn grid h-8 w-8"
            aria-label="Reset conversation"
            title="New conversation"
            onClick={resetChat}
          >
            <SquarePen size={13} />
          </button>
          <button type="button" className="icon-btn grid h-8 w-8" aria-label="Close Assistant" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Confidentiality Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/80 bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-4 py-1.5 text-[0.67rem] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Lock size={11} className="text-emerald-600 dark:text-emerald-400" />
          Public product guide · Never accesses private dashboards
        </span>
        <span className="hidden items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 sm:inline-flex">
          <ShieldCheck size={11} /> Confidential
        </span>
      </div>

      {/* Captured email badge if already shared */}
      {sentToEmail && (
        <div className="flex items-center gap-2 border-b border-emerald-500/20 bg-emerald-500/10 px-4 py-1.5 text-[0.7rem] font-medium text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 size={13} className="shrink-0" />
          <span className="truncate">Team notified · replies go to {sentToEmail}</span>
        </div>
      )}

      {/* Body: either Team Email Handoff Form OR Conversational Chat Thread */}
      {showContactForm ? (
        <form onSubmit={submitToTeam} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] p-3 text-xs text-[var(--muted)]">
            <p className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
              <UserCheck size={14} className="text-[var(--primary)]" />
              Send directly to the TechHubAfrica Team
            </p>
            <p className="mt-1 leading-relaxed">
              Share your name and email so our Platform Admin team receives your message (along with our chat) and can reply directly to you.
            </p>
          </div>

          <label className="field-label">
            Your Name
            <input
              className="field"
              required
              minLength={2}
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
            />
          </label>
          <label className="field-label">
            Your Email Address
            <input
              className="field"
              type="email"
              required
              value={visitorEmail}
              onChange={(e) => setVisitorEmail(e.target.value)}
            />
          </label>
          <label className="field-label">
            Organisation (optional)
            <input
              className="field"
              value={visitorOrg}
              onChange={(e) => setVisitorOrg(e.target.value)}
            />
          </label>
          <label className="field-label">
            Your Message or Question
            <textarea
              className="field min-h-[78px]"
              required
              value={visitorNote}
              onChange={(e) => setVisitorNote(e.target.value)}
            />
          </label>

          {sendError && (
            <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
              {sendError}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button type="submit" disabled={sendingToTeam} className="btn slim flex-1 justify-center">
              {sendingToTeam ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {sendingToTeam ? "Sending…" : "Send to Team"}
            </button>
            <button
              type="button"
              disabled={sendingToTeam}
              onClick={() => setShowContactForm(false)}
              className="btn ghost slim"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Conversation thread */}
          <div className="max-h-[340px] min-h-[210px] flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
            {thread.map((item) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={item.role === "you" ? "flex justify-end" : "flex items-start gap-2.5"}
              >
                {item.role === "ai" && (
                  <span
                    className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl text-white shadow-xs"
                    style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                  >
                    <Sparkles size={13} />
                  </span>
                )}
                <div
                  className={
                    item.role === "you"
                      ? "max-w-[82%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[0.84rem] leading-relaxed text-white shadow-sm"
                      : "min-w-0 max-w-[88%] flex-1 space-y-2 rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-3 shadow-2xs"
                  }
                  style={
                    item.role === "you"
                      ? { background: "linear-gradient(135deg, var(--primary), color-mix(in oklab, var(--primary) 82%, black))" }
                      : undefined
                  }
                >
                  {item.role === "you" ? (
                    <p className="whitespace-pre-wrap break-words">{item.text}</p>
                  ) : (
                    <FormattedAiText text={item.text} />
                  )}

                  {item.links && item.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)]/70 pt-2">
                      {item.links.map((link) => (
                        <Link
                          key={link.href + link.label}
                          href={link.href}
                          onClick={onClose}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.72rem] font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]"
                        >
                          {link.label}
                          <ArrowUpRight size={12} />
                        </Link>
                      ))}
                    </div>
                  )}

                  {item.suggestTeamHandoff && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => openTeamForm()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-[0.72rem] font-bold text-white shadow-sm transition hover:opacity-95"
                      >
                        <Mail size={12} />
                        Message our team (leave email)
                      </button>
                    </div>
                  )}

                  {item.role === "ai" && (
                    <div className="flex items-center justify-end pt-0.5 text-[0.64rem] text-[var(--muted)]">
                      <button
                        type="button"
                        onClick={() => void copyPublicReply(item.id, item.text)}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                      >
                        {copiedId === item.id ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                        <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}

            {thinking && (
              <div className="flex items-center gap-2.5">
                <span
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-xl text-white"
                  style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                >
                  <Sparkles size={13} />
                </span>
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-2.5">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)] [animation-delay:-0.25s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)] [animation-delay:-0.12s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--primary)]" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Contextual conversation chips */}
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto border-t border-[var(--line)]/60 bg-[color-mix(in_oklab,var(--bg)_30%,var(--surface))] px-3.5 py-2 sm:flex-wrap">
            {activePrompts.slice(0, 4).map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={thinking}
                className="shrink-0 whitespace-nowrap rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.71rem] font-medium text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
                onClick={() => sendChat(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Modern ChatGPT-Style Chat Input */}
          <form
            className="border-t border-[var(--line)] bg-[var(--surface)] px-3.5 pb-3 pt-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              sendChat(input);
            }}
          >
            <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3 py-1.5 shadow-inner transition focus-within:border-[var(--primary)] focus-within:bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--primary)]/15">
              <input
                className="min-h-[32px] flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={locale === "fr" ? "Dites bonjour ou posez une question…" : "Message Assistant… (say hi or ask anything)"}
                aria-label="Message Assistant"
              />
              <button
                type="submit"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white shadow-sm transition hover:brightness-105 disabled:opacity-35"
                style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                disabled={!input.trim() || thinking}
                aria-label="Send message"
              >
                <ArrowUp size={16} strokeWidth={2.4} />
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
