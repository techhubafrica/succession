import type { PublicContactInfo } from "@/lib/social";
import type { PublicBillingSummary } from "@/lib/payment-types";
import { convertCurrencyAmount, formatMoney } from "@/lib/payment-types";

export type PublicChatLink = {
  label: string;
  href: string;
};

export type PublicChatMemory = {
  visitorName?: string;
  visitorEmail?: string;
  turnCount: number;
};

export type PublicChatReply = {
  text: string;
  followUps?: string[];
  links?: PublicChatLink[];
  detectedName?: string;
  detectedEmail?: string;
  suggestTeamHandoff?: boolean;
};

const EMAIL_RE = /\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\b/i;

function extractEmail(input: string): string | undefined {
  const m = input.match(EMAIL_RE);
  return m ? m[1].toLowerCase() : undefined;
}

function extractName(input: string): string | undefined {
  const patterns = [
    /\b(?:[Mm]y name is|[Cc]all me|[Tt]his is)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)/,
    /\b(?:[Ii] am|[Ii]'m|[Ii]m)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)/,
    /\b(?:my name is|call me)\s+([a-z]{2,20}(?:\s+[a-z]{2,20})?)\b/i,
    /\b(?:je m'appelle)\s+([a-zA-ZÀ-ÿ]{2,20}(?:\s+[a-zA-ZÀ-ÿ]{2,20})?)\b/i,
  ];
  const stopWords = new Set([
    "fine", "good", "well", "great", "okay", "ok", "happy", "here", "looking",
    "interested", "trying", "asking", "ready", "new", "from", "just", "doing",
    "not", "very", "really", "super", "a", "an", "the", "in", "at", "on", "to",
    "having", "confused", "curious", "wondering", "checking", "visiting",
    "locked", "unable", "getting", "blocked", "stuck", "experiencing", "facing",
    "seeing", "using", "running", "testing", "needing", "wanting", "hoping",
    "searching", "exploring", "logged", "signed", "resetting", "importing",
    "uploading", "struggling", "sorry", "still", "also", "already", "currently",
    "actually", "based", "working", "calling", "writing", "reaching", "contacting",
    "about", "back", "out", "for", "with", "of", "up", "off", "into",
  ]);
  for (const re of patterns) {
    const m = input.match(re);
    if (!m?.[1]) continue;
    const raw = m[1].trim();
    const words = raw.split(/\s+/);
    if (words.some((w) => stopWords.has(w.toLowerCase()))) continue;
    return words
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }
  return undefined;
}

function timeGreeting(locale: string): string {
  const hr = new Date().getHours();
  if (locale === "fr") {
    return hr < 18 ? "Bonjour" : "Bonsoir";
  }
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function summarizePlans(billing?: PublicBillingSummary | null): string {
  if (!billing || !billing.plans.length) {
    return "We offer Starter / Trial, Growth, and Enterprise plans with both monthly and annual billing, plus a free sandbox to try everything out first.";
  }
  const cur = billing.fx?.displayCurrency || "GHS";
  const parts = billing.plans.slice(0, 4).map((p) => {
    const amt = convertCurrencyAmount(p.monthlyPrice, p.currency, cur, billing.fx);
    const priceLabel = p.monthlyPrice <= 0 ? "Free" : `${formatMoney(amt, cur)}/mo`;
    return `${p.name} (${priceLabel}, up to ${p.seats.toLocaleString()} seats)`;
  });
  return `Here are our current plans: ${parts.join(" · ")}. You can switch between monthly and annual billing anytime.`;
}

function hasAny(q: string, words: string[]): boolean {
  return words.some((w) => {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(q);
  });
}

export function buildWelcomeMessage(locale: string, visitorName?: string): PublicChatReply {
  const greet = timeGreeting(locale);
  const who = visitorName ? `, ${visitorName}` : "";
  if (locale === "fr") {
    return {
      text: `${greet}${who} ! Je suis Aegis, votre assistant virtuel. Comment allez-vous aujourd'hui ? Nous pouvons discuter librement ou explorer notre plateforme de gestion des talents et de relève.`,
      followUps: ["Comment ça va ?", "Comment fonctionne Aegis ?", "Voir les tarifs", "Parler à l'équipe"],
    };
  }
  return {
    text: `${greet}${who}! I'm Aegis — great to meet you. How are you doing today? Feel free to say hi, chat, or ask me anything about the platform whenever you're ready.`,
    followUps: ["How are you?", "What does Aegis do?", "Plans & pricing", "Talk to the team"],
  };
}

export function answerPublicVisitor(params: {
  question: string;
  locale?: string;
  memory?: PublicChatMemory;
  contact?: PublicContactInfo;
  billing?: PublicBillingSummary | null;
}): PublicChatReply {
  const raw = params.question.trim();
  const q = raw.toLowerCase();
  const locale = params.locale === "fr" ? "fr" : "en";
  const detectedEmail = extractEmail(raw);
  const detectedName = extractName(raw);
  const name = detectedName || params.memory?.visitorName;
  const hiName = name ? ` ${name}` : "";
  const contactEmail = params.contact?.email || "info@techhubafrica.org";
  const phone1 = params.contact?.phones?.[0] || "+233 550 425 321";

  // 0. Strict Confidentiality Guard: public Ask Aegis NEVER exposes private company dashboards, employee records, or credentials
  if (
    /\b(other compan(?:y|ies)'?s? data|client (?:dashboard|data|employees)|employee (?:records?|list|salaries|kpis?)|show me (?:a company|someone'?s?|user'?s?) dashboard|admin password|password hash|secret key|api key|database|list all (?:companies|organisations|organizations|users|customers)|who uses aegis|meridian bank'?s? (?:employees|staff|data))\b/i.test(
      q,
    )
  ) {
    return {
      detectedName,
      text: `For strict confidentiality, the public Ask Aegis assistant only shares general product, pricing, and onboarding information — it never accesses any private company dashboard, employee records, customer list, or account credentials. Once you sign in to your own workspace, your in-app Aegis AI answers questions strictly from your own isolated dashboard.`,
      links: [{ label: "Security Posture", href: "/security" }, { label: "Sign In", href: "/login" }],
      followUps: ["How does tenant isolation work?", "What does Aegis do?", "Plans & pricing"],
    };
  }

  // 1. Visitor shared an email address directly in chat
  if (detectedEmail) {
    const alsoHasQuestion = raw.replace(EMAIL_RE, "").trim().length > 18;
    return {
      detectedEmail,
      detectedName,
      suggestTeamHandoff: true,
      text: alsoHasQuestion
        ? `Thanks${hiName}! I've noted your email (${detectedEmail}). Click "Send to our team" below and I'll forward your message and this conversation straight to our support team so they can reply to you directly.`
        : `Got it${hiName} — I've noted ${detectedEmail}! Whenever you'd like a human team member to follow up with you there, just click "Send to our team" below, or feel free to keep chatting with me here.`,
      followUps: ["Send this to the team", "Tell me about pricing", "How do I create an account?"],
    };
  }

  // 2. Explicit request to talk to a human / support / contact / email / phone
  if (
    hasAny(q, [
      "talk to a human", "speak to someone", "real person", "human agent", "talk to the team",
      "parler à l'équipe", "support team", "contact you", "reach you", "call you",
      "phone number", "email address", "where are you located", "office", "send message",
      "send to team", "send this to the team", "leave my email",
    ])
  ) {
    return {
      detectedName,
      suggestTeamHandoff: true,
      text: `I'd be happy to connect you directly with our team${hiName}! Click "Message our team" below to drop your name and email — your message and our chat go straight to our Platform Admin team so they can reply to your email. You can also reach us at ${contactEmail} or ${phone1}.`,
      links: [{ label: "Contact page", href: "/contact" }, { label: "Book walkthrough", href: "/book" }],
      followUps: ["Plans & pricing", "Create an account"],
    };
  }

  // 3. Natural conversation: Greetings & opening pleasantries
  const isGreetingOnly =
    hasAny(q, [
      "hi", "hello", "hey", "hiya", "howdy", "yo", "sup", "good morning", "good afternoon",
      "good evening", "good day", "morning", "afternoon", "evening", "bonjour", "salut",
      "bonsoir", "akwaaba", "greetings",
    ]) && raw.split(/\s+/).length <= 6;

  if (isGreetingOnly && !hasAny(q, ["price", "pricing", "plan", "leave", "succession", "account", "login", "demo"])) {
    const greet = timeGreeting(locale);
    if (locale === "fr") {
      return {
        detectedName,
        text: `${greet}${hiName} ! Ravi de vous rencontrer. Comment se passe votre journée ? Dites-moi ce que vous recherchez ou posez-moi n'importe quelle question.`,
        followUps: ["Je vais bien, merci !", "Que fait Aegis ?", "Voir les tarifs", "Parler à l'équipe"],
      };
    }
    return {
      detectedName,
      text: `${greet}${hiName}! Lovely to hear from you. How's your day going so far? Whenever you're ready, we can chat or I can walk you through anything about Aegis.`,
      followUps: ["I'm doing great!", "What can Aegis do?", "Plans & pricing", "Create an account"],
    };
  }

  // 4. "How are you?" / small talk
  if (
    hasAny(q, [
      "how are you", "how are u", "how r u", "how's it going", "hows it going",
      "how is your day", "how are things", "what's up", "whats up", "comment ça va", "ça va",
    ])
  ) {
    return {
      detectedName,
      text: locale === "fr"
        ? `Je vais très bien, merci${hiName} ! Et vous, comment allez-vous ? Comment puis-je vous aider aujourd'hui ?`
        : `I'm doing wonderfully, thank you for asking${hiName}! How are you doing today? Are you exploring workforce or succession planning for an organisation, or just looking around?`,
      followUps: ["I'm doing well!", "For my organisation", "Just exploring", "Plans & pricing"],
    };
  }

  // 5. Visitor replying that they're doing well / explicitly introducing themselves
  const isExplicitIntro = /\b(my name is|call me|i am called|name's)\b/i.test(raw);
  const looksLikeSupportOrProduct = hasAny(q, [
    "login", "log in", "sign in", "locked", "password", "error", "bug", "broken",
    "help", "issue", "problem", "unable", "cant", "can't", "failed", "reset",
    "price", "pricing", "cost", "plan", "trial", "demo", "security", "feature",
    "import", "leave", "succession", "support", "contact", "account",
  ]);
  if (
    (detectedName && isExplicitIntro && raw.split(/\s+/).length <= 8 && !looksLikeSupportOrProduct) ||
    hasAny(q, [
      "i'm good", "im good", "i am good", "i'm fine", "im fine", "i am fine",
      "doing well", "doing great", "i'm great", "all good", "not bad", "pretty good",
      "je vais bien", "just exploring", "looking around",
    ])
  ) {
    return {
      detectedName,
      text: `Glad to hear it${hiName}! Take your time — whether you're curious about how Aegis handles succession planning, leave approvals, appraisals, or pricing for your team, just ask me like you would a colleague.`,
      followUps: ["What does Aegis do?", "How does succession AI work?", "Plans & pricing", "How do I start?"],
    };
  }

  // 6. "Who are you?" / "What is your name?" / "Are you a bot?"
  if (
    hasAny(q, [
      "who are you", "what are you", "what is your name", "whats your name", "your name",
      "are you human", "are you a bot", "are you ai", "are you real",
    ])
  ) {
    return {
      detectedName,
      text: `I'm Aegis — the virtual assistant for the Aegis People, Succession & Governance platform! I can chat with you, answer questions about how the system works, and whenever you'd like to speak with our human team, I can pass your message and email straight to them.`,
      followUps: ["What does Aegis do?", "Plans & pricing", "Talk to the team"],
    };
  }

  // 7. Gratitude / acknowledgements / farewells
  if (hasAny(q, ["thank you", "thanks", "thx", "appreciate", "merci", "cheers"])) {
    return {
      detectedName,
      text: `You're very welcome${hiName}! Is there anything else I can help you with, or would you like me to connect you with our team?`,
      followUps: ["Plans & pricing", "Create an account", "Talk to the team"],
    };
  }

  if (hasAny(q, ["bye", "goodbye", "see you", "later", "good night", "au revoir", "take care"])) {
    return {
      detectedName,
      text: `Take care${hiName}! It was great chatting with you. Feel free to come back anytime — and if you'd like us to follow up by email, you can drop your contact details anytime.`,
      followUps: ["Create an account", "Talk to the team"],
    };
  }

  if (hasAny(q, ["ok", "okay", "cool", "awesome", "nice", "great", "got it", "understood", "alright"]) && raw.split(/\s+/).length <= 4) {
    return {
      detectedName,
      text: `Awesome${hiName}! What would you like to explore next — features, pricing, trying the sample workspace, or creating an account?`,
      followUps: ["What does Aegis do?", "Plans & pricing", "Create an account"],
    };
  }

  // 8. Overview: "What does Aegis do?" / "For my organisation" / "Help"
  if (
    hasAny(q, [
      "what does aegis do", "what is aegis", "tell me about aegis", "how does aegis work",
      "what can aegis do", "what can you do", "features", "modules", "for my organisation",
      "for my organization", "for my company", "about the system", "explain the system", "help",
    ])
  ) {
    return {
      detectedName,
      text: `Aegis is an all-in-one People, Succession & Governance platform built for banks, universities, hospitals, corporates, and public institutions. It brings together Succession Planning (9-Box + AI-weighted Random Selector), Multi-step Leave Workflows, Performance & OKRs, Brand Studio (your own logo, colours & portal URLs), Email & SMTP, and Audit Governance — all with human-in-the-loop AI.`,
      links: [{ label: "Explore Features", href: "/features" }, { label: "Create Account", href: "/register" }],
      followUps: ["How does succession AI work?", "Plans & pricing", "Can we customize our brand?"],
    };
  }

  // 9. Succession planning & AI Random Selector
  if (hasAny(q, ["succession", "successor", "9-box", "9 box", "bench", "random selector", "readiness", "relève", "releve", "critical role"])) {
    return {
      detectedName,
      text: `Aegis maps every critical position across your institution with readiness horizons (Ready Now, 1–2 Years, 3–5 Years), a 9-Box talent matrix, and competency gap analysis. Leaders can designate any role for succession, review AI readiness insights alongside their own personal checks, and even use our AI-Weighted Random Selector Engine to pick the strongest candidate — while humans always make the final approval.`,
      links: [{ label: "Explore AI Engine", href: "/ai" }, { label: "Try Free Sandbox", href: "/register" }],
      followUps: ["How does leave work?", "Plans & pricing", "Talk to the team"],
    };
  }

  // 10. Leave & Workflows
  if (hasAny(q, ["leave", "vacation", "holiday", "absence", "workflow", "approval", "congé", "conges"])) {
    return {
      detectedName,
      text: `Leave follows the exact approval chain your institution configures — for example, short sick leave can stop at a supervisor while longer leave escalates through regional HR and leadership. Balances, public holidays, probation rules, and cover recommendations are checked automatically, and employees always see who holds their request.`,
      links: [{ label: "See Features", href: "/features" }],
      followUps: ["How does succession AI work?", "Plans & pricing"],
    };
  }

  // 11. Pricing, Plans & Payment Methods (Local + Foreign)
  if (hasAny(q, ["price", "pricing", "plan", "plans", "cost", "how much", "subscribe", "subscription", "payment", "pay", "paystack", "rushpay", "stripe", "paypal", "flutterwave", "dollar", "cedi", "ghs", "usd", "prix", "tarif"])) {
    return {
      detectedName,
      text: `${summarizePlans(params.billing)} We support both local payments (RushPay & Paystack for Ghana Cedis & Mobile Money) and foreign international payments (Stripe, PayPal & Flutterwave for USD, EUR & GBP cards).`,
      links: [{ label: "View Pricing", href: "/pricing" }, { label: "Create Account", href: "/register" }],
      followUps: ["How do I create an account?", "Talk to the team"],
    };
  }

  // 12. Account creation, Personal vs Institution accounts, Login, Sample
  if (hasAny(q, ["register", "sign up", "signup", "create account", "how do i start", "get started", "trial", "sandbox", "personal account", "employee", "login", "sign in", "portal"])) {
    return {
      detectedName,
      text: `Getting started takes under two minutes! On the Create Account page you can set up an Institution workspace (with your own custom branding and portal link) or a Personal Account (as an employee, supervisor, or individual — which automatically links to your company when they join or import their workforce). After reviewing your details, you pick your plan and enter your dashboard right away.`,
      links: [{ label: "Create Account", href: "/register" }, { label: "Sign In", href: "/login" }],
      followUps: ["Plans & pricing", "Is my data secure?", "Talk to the team"],
    };
  }

  // 13. AI & AutoPilot
  if (hasAny(q, ["ai", "autopilot", "artificial intelligence", "assistant", "automation", "ia"])) {
    return {
      detectedName,
      text: `Aegis AI & AutoPilot are strictly human-in-the-loop. Inside your workspace, AI answers questions from your own live balances, org structure, and succession slates, drafts cover suggestions, and highlights single-point-of-failure risks — but it never declines leave or makes promotion or disciplinary decisions without human sign-off.`,
      links: [{ label: "See Aegis AI", href: "/ai" }],
      followUps: ["Is my data secure?", "Plans & pricing"],
    };
  }

  // 14. Branding, White-label, Languages, Industries
  if (hasAny(q, ["brand", "logo", "colour", "color", "theme", "custom", "white label", "language", "french", "arabic", "industry", "industries", "bank", "school", "hospital", "university"])) {
    return {
      detectedName,
      text: `Every institution can publish its own name, logo, cover banner, primary/accent/sidebar colours, typography, and custom personal sign-in URLs (/portal/...) from Brand Studio. Aegis ships with 6 flagship industry packs (Banking, Schools, Universities, Healthcare, Corporate, Agriculture), 21+ sector families, and 10 workspace languages including French and Arabic RTL.`,
      links: [{ label: "Explore Features", href: "/features" }, { label: "Create Account", href: "/register" }],
      followUps: ["Plans & pricing", "Is my data secure?"],
    };
  }

  // 15. Security, Privacy, Compliance, Password Reset
  if (hasAny(q, ["security", "secure", "privacy", "gdpr", "compliance", "audit", "mfa", "2fa", "authenticator", "password", "lockout", "data"])) {
    return {
      detectedName,
      text: `Security is built into every layer: strict tenant isolation (even Platform Admins cannot see private institution employee data without consent), opt-in TOTP authenticator MFA, automatic 15-minute lockout after 5 failed logins, verified email password reset, hash-chained audit logs, and GDPR / Ghana Act 843 alignment.`,
      links: [{ label: "Security Posture", href: "/security" }],
      followUps: ["Plans & pricing", "Create an account", "Talk to the team"],
    };
  }

  // 16. Demo / Walkthrough
  if (hasAny(q, ["demo", "walkthrough", "meeting", "schedule", "presentation", "book"])) {
    return {
      detectedName,
      text: `We'd love to walk you through Aegis live${hiName}! You can book a tailored walkthrough on our booking page, try the free sample workspace immediately, or leave your email right here so our team reaches out to you.`,
      links: [{ label: "Book Walkthrough", href: "/book" }, { label: "Create Account", href: "/register" }],
      suggestTeamHandoff: true,
      followUps: ["Plans & pricing", "Talk to the team"],
    };
  }

  // 17. Natural conversational fallback + invite to leave email for the team
  return {
    detectedName,
    suggestTeamHandoff: true,
    text: `That's a great question${hiName}! I'm an automated guide focused on Aegis (succession planning, leave workflows, performance, branding, security, and plans), so I want to make sure you get an exact answer. You can ask me about any of those, or click "Message our team" below to leave your email and send your question directly to our team!`,
    followUps: ["What does Aegis do?", "Plans & pricing", "Create an account", "Talk to the team"],
  };
}
