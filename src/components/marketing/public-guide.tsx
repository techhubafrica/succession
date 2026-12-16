"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  Mail,
  RotateCcw,
  Send,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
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
          setBilling({ plans: data.plans, fx: data.fx, providers: data.providers });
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
    if (!question) return;
    setInput("");

    // Shortcut chips that directly open the team email handoff form
    const lower = question.toLowerCase();
    if (
      lower === "send this to the team" ||
      lower === "send to our team" ||
      lower === "talk to the team" ||
      lower === "parler à l'équipe"
    ) {
      const stamp = Date.now();
      const reply = answerPublicVisitor({ question, locale, memory, contact, billing });
      const appended: ThreadItem[] = [
        { id: `u-${stamp}`, role: "you", text: question },
        {
          id: `a-${stamp}`,
          role: "ai",
          text: reply.text,
          links: reply.links,
          followUps: reply.followUps,
          suggestTeamHandoff: true,
        },
      ];
      setThread((cur) => [...cur, ...appended].slice(-24));
      openTeamForm();
      return;
    }

    const reply = answerPublicVisitor({ question, locale, memory, contact, billing });
    const nextMemory: PublicChatMemory = {
      visitorName: reply.detectedName || memory.visitorName,
      visitorEmail: reply.detectedEmail || memory.visitorEmail,
      turnCount: memory.turnCount + 1,
    };
    setMemory(nextMemory);
    if (reply.detectedName && !visitorName) setVisitorName(reply.detectedName);
    if (reply.detectedEmail && !visitorEmail) setVisitorEmail(reply.detectedEmail);

    const stamp = Date.now();
    const appended: ThreadItem[] = [
      { id: `u-${stamp}`, role: "you", text: question },
      {
        id: `a-${stamp}`,
        role: "ai",
        text: reply.text,
        links: reply.links,
        followUps: reply.followUps,
        suggestTeamHandoff: reply.suggestTeamHandoff,
      },
    ];
    setThread((cur) => [...cur, ...appended].slice(-24));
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
          text: `Thank you, ${visitorName.trim()}! Your message and our conversation have been delivered to the Aegis Platform team. We'll reply to you at ${confirmedEmail} shortly. Feel free to keep chatting here anytime!`,
          followUps: ["What does Aegis do?", "Plans & pricing", "Create an account"],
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
  const activePrompts = lastAi?.followUps?.length ? lastAi.followUps : ["What does Aegis do?", "Plans & pricing", "Talk to the team"];

  return (
    <div className="assistant flex max-h-[76dvh] flex-col">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white shadow-sm"
            style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
          >
            <Sparkles size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="kicker !m-0">{kicker}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-bold text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Online
              </span>
            </div>
            <p className="truncate font-semibold leading-tight">{title}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => (showContactForm ? setShowContactForm(false) : openTeamForm())}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[0.68rem] font-bold transition ${
              showContactForm
                ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                : "border-[var(--line)] bg-[var(--surface)] text-[var(--primary)] hover:border-[var(--primary)]/50"
            }`}
            title="Send a message with your email to our team"
          >
            <Mail size={12} />
            <span>{showContactForm ? "Back to chat" : "Email team"}</span>
          </button>
          <button
            type="button"
            className="icon-btn grid"
            aria-label="Reset conversation"
            title="New conversation"
            onClick={resetChat}
          >
            <RotateCcw size={13} />
          </button>
          <button type="button" className="icon-btn grid" aria-label="Close Ask Aegis" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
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
              Send directly to the Aegis Team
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
          <div className="max-h-[310px] min-h-[190px] flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
            {thread.map((item) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={item.role === "you" ? "flex justify-end" : "flex justify-start"}
              >
                <div
                  className={
                    item.role === "you"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--primary)] px-3.5 py-2.5 text-[0.83rem] leading-relaxed text-white shadow-sm"
                      : "max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] px-3.5 py-2.5 text-[0.83rem] leading-relaxed text-[var(--ink)]"
                  }
                >
                  <p className="whitespace-pre-line">{item.text}</p>

                  {item.links && item.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.links.map((link) => (
                        <Link
                          key={link.href + link.label}
                          href={link.href}
                          onClick={onClose}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.72rem] font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]"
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
                </div>
              </motion.div>
            ))}
            <div ref={endRef} />
          </div>

          {/* Contextual conversation chips */}
          <div className="flex flex-wrap gap-1.5 border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_35%,var(--surface))] px-4 py-2">
            {activePrompts.slice(0, 4).map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[0.71rem] font-medium text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                onClick={() => sendChat(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Chat input */}
          <form
            className="flex items-center gap-2 border-t border-[var(--line)] bg-[var(--surface)] px-3 py-2.5"
            onSubmit={(event) => {
              event.preventDefault();
              sendChat(input);
            }}
          >
            <input
              className="field !min-h-[40px] !py-2 !text-sm"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={locale === "fr" ? "Dites bonjour ou posez une question…" : "Say hello or ask anything…"}
              aria-label="Message Ask Aegis"
            />
            <button
              type="submit"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--primary)] text-white shadow-sm transition hover:opacity-95 disabled:opacity-40"
              disabled={!input.trim()}
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
