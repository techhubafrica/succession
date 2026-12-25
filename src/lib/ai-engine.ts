import { answerAboutTree, rolesInScope, visiblePulses } from "./cascade";
import { closingBalance, suggestCoverage } from "./leave-engine";
import { formatScore, gradeFromScore, rag, weightedScore } from "./performance-engine";
import { can } from "./permissions";
import { fullName, peopleInScope, todayIso } from "./scope";
import { credentialGaps, isSinglePoint, matchSuccessor, successionHealth } from "./succession-engine";
import { PLATFORM_LABEL, hasPlatformPermission, resolvePlatformConfig } from "./suite";
import type { AiItem, PlatformAccount, SessionUser, Snapshot } from "./types";

export type AiLink = {
  label: string;
  href: string;
};

export type AiChatTurn = {
  role: "you" | "ai";
  text: string;
  topic?: string;
};

export type AiReply = {
  text: string;
  links?: AiLink[];
  followUps?: string[];
  topic?: string;
  confidentialityGuard?: boolean;
};

export type AiInsight = {
  id: string;
  severity: "ok" | "info" | "warn" | "critical";
  title: string;
  detail: string;
  metric?: string;
  href?: string;
  prompt: string;
};

const OPEN_LEAVE_STATUSES = new Set(["submitted", "in_review", "in_progress"]);

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function pageLabel(pathname: string, isPlatform: boolean): string {
  if (isPlatform) {
    if (pathname.includes("/organisations")) return "Organisations";
    if (pathname.includes("/network")) return "Structure & Network";
    if (pathname.includes("/subscriptions")) return "Subscriptions";
    if (pathname.includes("/support")) return "Support Desk";
    if (pathname.includes("/usage")) return "Usage Analytics";
    if (pathname.includes("/reports")) return "Platform Reports";
    if (pathname.includes("/staff")) return "Platform Staff";
    if (pathname.includes("/configuration")) return "Configuration";
    if (pathname.includes("/audit")) return "Platform Audit Logs";
    return "Platform Operations";
  }
  if (pathname.includes("/succession")) return "Succession Planning";
  if (pathname.includes("/positions")) return "Position & Strategic roles";
  if (pathname.includes("/readiness")) return "Readiness";
  if (pathname.includes("/performance") || pathname.includes("/okr")) return "Performance & KPIs";
  if (pathname.includes("/leave")) return "Leave Management";
  if (pathname.includes("/people")) return "Employee Directory";
  if (pathname.includes("/org")) return "Organisation Structure";
  if (pathname.includes("/inbox")) return "AutoPilot Inbox";
  if (pathname.includes("/reports") || pathname.includes("/analytics")) return "Reports & Analytics";
  if (pathname.includes("/audit") || pathname.includes("/security") || pathname.includes("/governance")) return "Audit & Security";
  if (pathname.includes("/support")) return "Support";
  if (pathname.includes("/invites")) return "Invitations";
  if (pathname.includes("/messages")) return "Messages";
  if (pathname.includes("/notifications")) return "Notifications";
  if (pathname.includes("/training") || pathname.includes("/development") || pathname.includes("/career")) return "Development & Career";
  return "Dashboard";
}

export function getAssistantContextLabel(pathname: string, role: SessionUser["role"]): string {
  return pageLabel(pathname, role === "super_admin");
}

export function getContextualPrompts(user: SessionUser, pathname: string): string[] {
  if (user.role === "super_admin") {
    if (pathname.includes("/organisations")) return ["Active & suspended orgs", "High seat utilisation", "Executive briefing", "Pending approvals"];
    if (pathname.includes("/subscriptions")) return ["Overdue renewals", "Renewals due soon", "Seat capacity summary", "Plan breakdown"];
    if (pathname.includes("/support")) return ["Open support cases", "Urgent tickets", "Response summary", "Executive briefing"];
    if (pathname.includes("/audit")) return ["Security & failed logins", "Recent audit events", "2FA adoption", "Executive briefing"];
    if (pathname.includes("/reports") || pathname.includes("/usage")) return ["Executive briefing", "Seat capacity summary", "Industry breakdown", "Renewals due soon"];
    if (pathname.includes("/network")) return ["Organisation structures", "Active & suspended orgs", "Seat capacity summary", "Executive briefing"];
    if (pathname.includes("/configuration") || pathname.includes("/staff")) return ["2FA adoption", "Session & retention policy", "Security & failed logins", "Executive briefing"];
    return ["Executive briefing", "Renewals due soon", "Open support cases", "Security & failed logins"];
  }

  if (pathname.includes("/succession") || pathname.includes("/positions") || pathname.includes("/readiness")) {
    return ["Single points of failure", "Recommend top successors", "Bench coverage summary", "Executive briefing"];
  }
  if (pathname.includes("/performance") || pathname.includes("/okr") || pathname.includes("/calibration")) {
    return ["KPI performance summary", "Top performers", "KPIs needing attention", "Executive briefing"];
  }
  if (pathname.includes("/leave")) {
    return ["My leave balances", "Open leave queue", "Who needs leave cover?", "Executive briefing"];
  }
  if (pathname.includes("/people") || pathname.includes("/org")) {
    return ["Headcount by unit", "Recently joined staff", "Flagged credentials", "Who is in my scope?"];
  }
  if (pathname.includes("/inbox")) {
    return ["Pending AutoPilot drafts", "What can AutoPilot do?", "Single points of failure", "Flagged credentials"];
  }
  if (pathname.includes("/audit") || pathname.includes("/security") || pathname.includes("/governance")) {
    return ["Recent audit events", "2FA & security status", "Flagged credentials", "Executive briefing"];
  }
  if (pathname.includes("/reports") || pathname.includes("/analytics")) {
    return ["Executive briefing", "Succession & risk summary", "KPI performance summary", "Flagged credentials"];
  }
  if (user.role === "employee") {
    return ["My leave balances", "My KPI score", "My readiness & career", "My portal link"];
  }
  return ["Executive briefing", "Single points of failure", "Open leave queue", "Pending AutoPilot drafts"];
}

/**
 * Computes real-time AI insights for whichever dashboard the user is viewing.
 * Strictly respects role scope and platform tenant-isolation boundaries.
 */
export function computeDashboardInsights(
  snapshot: Snapshot,
  user: SessionUser,
  pathname: string,
): AiInsight[] {
  if (user.role === "super_admin") {
    const orgs = snapshot.platformOrgs ?? [];
    const insights: AiInsight[] = [];
    const nowIso = todayIso();
    const soon = addDays(nowIso, 60);
    const lapsed = orgs.filter((o) => o.renewsOn && o.renewsOn < nowIso);
    const dueSoon = orgs.filter((o) => o.renewsOn && o.renewsOn >= nowIso && o.renewsOn <= soon);
    const highUsage = orgs.filter((o) => o.seats > 0 && o.usedSeats / o.seats >= 0.85);
    const openTickets = (snapshot.tickets ?? []).filter((t) => t.status !== "closed");
    const urgentTickets = openTickets.filter((t) => t.priority === "high" || t.priority === "urgent" || t.status === "waiting");
    const failedSessions = (snapshot.sessions ?? []).filter((s) => s.result === "failed" || s.result === "locked");
    const platformStaff = snapshot.users.filter((u) => Boolean(u.platformRole) && !u.blocked);
    const mfaMissing = platformStaff.filter((u) => !u.mfaEnabled);

    if (lapsed.length > 0) {
      insights.push({
        id: "plat-lapsed",
        severity: "critical",
        title: `${lapsed.length} overdue renewal${lapsed.length === 1 ? "" : "s"}`,
        detail: `${lapsed.slice(0, 2).map((o) => o.name).join(", ")} passed renewal date.`,
        metric: `${lapsed.length} overdue`,
        href: "/app/platform/subscriptions",
        prompt: "Overdue renewals",
      });
    } else if (dueSoon.length > 0) {
      insights.push({
        id: "plat-due",
        severity: "warn",
        title: `${dueSoon.length} renewal${dueSoon.length === 1 ? "" : "s"} due within 60 days`,
        detail: `Proactive renewal outreach recommended for ${dueSoon.slice(0, 2).map((o) => o.name).join(", ")}.`,
        metric: `${dueSoon.length} due`,
        href: "/app/platform/subscriptions",
        prompt: "Renewals due soon",
      });
    }

    if (openTickets.length > 0) {
      insights.push({
        id: "plat-tickets",
        severity: urgentTickets.length > 0 ? "warn" : "info",
        title: `${openTickets.length} open support ticket${openTickets.length === 1 ? "" : "s"}`,
        detail: urgentTickets.length > 0
          ? `${urgentTickets.length} waiting or high-priority — "${urgentTickets[0].subject}".`
          : `Latest case: "${openTickets[0].subject}".`,
        metric: `${openTickets.length} open`,
        href: "/app/platform/support",
        prompt: "Open support cases",
      });
    }

    if (highUsage.length > 0) {
      insights.push({
        id: "plat-seats",
        severity: "warn",
        title: `${highUsage.length} org${highUsage.length === 1 ? "" : "s"} above 85% seat capacity`,
        detail: `${highUsage[0].name} is at ${Math.round((highUsage[0].usedSeats / highUsage[0].seats) * 100)}% seat utilisation.`,
        metric: `${highUsage.length} near limit`,
        href: "/app/platform/subscriptions",
        prompt: "High seat utilisation",
      });
    }

    if (failedSessions.length > 0) {
      insights.push({
        id: "plat-sec",
        severity: "warn",
        title: `${failedSessions.length} failed sign-in attempt${failedSessions.length === 1 ? "" : "s"} logged`,
        detail: "Review authentication activity in the security audit trail.",
        metric: `${failedSessions.length} flagged`,
        href: "/app/platform/audit",
        prompt: "Security & failed logins",
      });
    } else if (mfaMissing.length > 0) {
      insights.push({
        id: "plat-mfa",
        severity: "info",
        title: "Strengthen control-plane security with 2FA",
        detail: `${mfaMissing.length} platform administrator account${mfaMissing.length === 1 ? "" : "s"} do not have authenticator 2FA enabled yet.`,
        metric: `${platformStaff.length - mfaMissing.length}/${platformStaff.length} 2FA`,
        href: "/app/platform/configuration#authenticator",
        prompt: "2FA adoption",
      });
    }

    if (insights.length < 3) {
      const activeOrgs = orgs.filter((o) => o.status === "active").length;
      insights.push({
        id: "plat-health",
        severity: "ok",
        title: orgs.length > 0 ? `${activeOrgs} of ${orgs.length} organisations active` : "Control plane ready for onboarding",
        detail: orgs.length > 0
          ? "All monitored tenant boundaries and audit chains are operating normally."
          : "No organisations have registered yet. New sign-ups will appear here automatically.",
        metric: `${orgs.length} orgs`,
        href: "/app/platform/organisations",
        prompt: "Executive briefing",
      });
    }

    return insights.slice(0, 4);
  }

  // Workspace / Company dashboards
  const people = peopleInScope(snapshot, user).filter((p) => p.status !== "separated");
  const roles = rolesInScope(snapshot, user);
  const health = successionHealth(roles);
  const openLeave = snapshot.requests.filter(
    (r) => people.some((p) => p.id === r.personId) && OPEN_LEAVE_STATUSES.has(r.status),
  );
  const uncoveredLeave = openLeave.filter((r) => !r.relieverId);
  const kpis = snapshot.kpis.filter((k) => people.some((p) => p.id === k.personId));
  const redKpis = kpis.filter((k) => rag(k) === "red");
  const flaggedCreds = people.flatMap((p) => credentialGaps(p).map((c) => ({ p, c })));
  const pendingAi = can(user.role, "ai.review")
    ? snapshot.ai.filter((item) => item.status === "pending")
    : [];

  const insights: AiInsight[] = [];

  if (people.length === 0 && user.role !== "employee") {
    insights.push({
      id: "ws-onboard-people",
      severity: "info",
      title: "Import or add your workforce",
      detail: "Add employees or upload a CSV/Excel roster to activate AutoPilot coverage, succession matching, and KPI analytics.",
      metric: "0 staff",
      href: "/app/people",
      prompt: "How do I get started?",
    });
  }

  if (health.failures.length > 0 && can(user.role, "succession.view")) {
    const first = health.failures[0];
    const match = matchSuccessor(snapshot, first)[0];
    insights.push({
      id: "ws-spof",
      severity: "critical",
      title: `${health.failures.length} single point${health.failures.length === 1 ? "" : "s"} of failure`,
      detail: match
        ? `${first.title} has no ready-now cover. Top candidate: ${fullName(match.person)} (${match.score}% fit).`
        : `${first.title} has no ready-now successor assigned yet.`,
      metric: `${health.coverage}% covered`,
      href: "/app/succession",
      prompt: "Single points of failure",
    });
  }

  if (uncoveredLeave.length > 0 && user.role !== "employee") {
    const req = uncoveredLeave[0];
    const owner = snapshot.people.find((p) => p.id === req.personId);
    insights.push({
      id: "ws-leave-cover",
      severity: "warn",
      title: `${uncoveredLeave.length} open leave request${uncoveredLeave.length === 1 ? "" : "s"} need cover`,
      detail: `${fullName(owner)} (${req.typeKey}, ${req.days}d) has no reliever assigned yet.`,
      metric: `${openLeave.length} open`,
      href: "/app/leave",
      prompt: "Who needs leave cover?",
    });
  } else if (openLeave.length > 0) {
    insights.push({
      id: "ws-leave-open",
      severity: "info",
      title: `${openLeave.length} active leave request${openLeave.length === 1 ? "" : "s"} in queue`,
      detail: "All open requests can be reviewed and approved in the leave desk.",
      metric: `${openLeave.length} active`,
      href: "/app/leave",
      prompt: "Open leave queue",
    });
  }

  if (flaggedCreds.length > 0) {
    insights.push({
      id: "ws-creds",
      severity: flaggedCreds.some((x) => x.c.status === "expired" || x.c.status === "missing") ? "critical" : "warn",
      title: `${flaggedCreds.length} credential${flaggedCreds.length === 1 ? "" : "s"} need attention`,
      detail: `${fullName(flaggedCreds[0].p)} — ${flaggedCreds[0].c.label} (${flaggedCreds[0].c.status}).`,
      metric: `${flaggedCreds.length} flagged`,
      href: "/app/people",
      prompt: "Flagged credentials",
    });
  }

  if (redKpis.length > 0) {
    const score = weightedScore(kpis);
    insights.push({
      id: "ws-kpi-red",
      severity: "warn",
      title: `${redKpis.length} KPI${redKpis.length === 1 ? "" : "s"} tracking behind target`,
      detail: `Weighted score is ${formatScore(score)}/5.0 (${gradeFromScore(score)}). Coaching focus: ${redKpis[0].name}.`,
      metric: `${formatScore(score)}/5`,
      href: "/app/performance",
      prompt: "KPIs needing attention",
    });
  }

  if (pendingAi.length > 0) {
    insights.push({
      id: "ws-ai-pending",
      severity: "info",
      title: `${pendingAi.length} AutoPilot draft${pendingAi.length === 1 ? "" : "s"} waiting for review`,
      detail: `Latest: ${pendingAi[0].title} (${pendingAi[0].confidence}% confidence). Human approval required.`,
      metric: `${pendingAi.length} waiting`,
      href: "/app/inbox",
      prompt: "Pending AutoPilot drafts",
    });
  }

  if (insights.length < 2) {
    const score = kpis.length ? weightedScore(kpis) : 0;
    insights.push({
      id: "ws-steady",
      severity: "ok",
      title: people.length > 0
        ? `${people.length} active ${people.length === 1 ? "person" : "people"} in ${pageLabel(pathname, false).toLowerCase()}`
        : "Aegis AI Assistant is active",
      detail: kpis.length
        ? `Weighted performance stands at ${formatScore(score)}/5.0 with ${health.coverage}% succession coverage.`
        : "Ask Aegis AI anything about leave, succession, performance, or compliance at any time.",
      metric: kpis.length ? `${formatScore(score)}/5` : "Live AI",
      href: "/app/inbox",
      prompt: "Executive briefing",
    });
  }

  return insights.slice(0, 4);
}

/**
 * Generates fresh, deduplicated, explainable AutoPilot recommendations from live workspace data.
 * Strictly adheres to Aegis governance: drafts only — never declines leave, never promotes, never disciplines.
 */
export function generateAutopilotDrafts(snapshot: Snapshot, session: SessionUser): AiItem[] {
  const people = (session.role === "super_admin" ? snapshot.people : peopleInScope(snapshot, session)).filter(
    (p) => p.status !== "separated",
  );
  const roles = session.role === "super_admin" ? snapshot.roles : rolesInScope(snapshot, session);
  const existingKeys = new Set(
    snapshot.ai
      .filter((item) => item.status === "pending")
      .map((item) => `${item.kind}:${item.relatedId ?? ""}:${item.suggestion?.personId ?? item.suggestion?.relieverId ?? ""}`),
  );

  const created: AiItem[] = [];
  const now = new Date().toISOString();
  const stamp = Date.now();

  // 1. Leave coverage recommendations for open requests without a reliever
  const openUncovered = snapshot.requests.filter(
    (req) =>
      people.some((p) => p.id === req.personId) &&
      ["submitted", "in_review"].includes(req.status) &&
      !req.relieverId,
  );
  for (const req of openUncovered.slice(0, 4)) {
    const owner = snapshot.people.find((p) => p.id === req.personId);
    if (!owner) continue;
    const cover = suggestCoverage(snapshot, owner, req.start, req.end)[0];
    if (!cover) continue;
    const dedupe = `coverage:${req.id}:${cover.personId}`;
    if (existingKeys.has(dedupe)) continue;
    existingKeys.add(dedupe);
    created.push({
      id: `ai-cov-${stamp}-${created.length + 1}`,
      kind: "coverage",
      title: `Cover for ${fullName(owner)} (${req.typeKey})`,
      summary: `${cover.name} is the strongest available reliever for ${req.start} to ${req.end} at ${cover.confidence}% confidence.`,
      reasoning: cover.reasons.length ? cover.reasons : ["Available across the requested dates with matching unit context."],
      confidence: cover.confidence,
      sources: ["Roster", "Skills", "Credentials", "Approved leave"],
      status: "pending",
      relatedId: req.id,
      suggestion: { relieverId: cover.personId },
      createdAt: now,
    });
  }

  // 2. Succession bench recommendations for strategic roles without ready-now cover
  const exposedRoles = roles
    .filter((role) => isSinglePoint(role) || role.successors.length === 0 || !role.successors.some((s) => !s.provisional && s.readiness === "ready_now"))
    .sort((a, b) => b.impact * b.vacancy - a.impact * a.vacancy);
  for (const role of exposedRoles.slice(0, 5)) {
    const candidates = matchSuccessor(snapshot, role).filter(
      (c) => !role.successors.some((s) => s.personId === c.person.id),
    );
    const best = candidates[0];
    if (!best) continue;
    const dedupe = `successor:${role.id}:${best.person.id}`;
    if (existingKeys.has(dedupe)) continue;
    existingKeys.add(dedupe);
    const dept = snapshot.units.find((u) => u.id === best.person.unitId)?.name ?? "Organisation";
    created.push({
      id: `ai-suc-${stamp}-${created.length + 1}`,
      kind: "successor",
      title: `${best.crossDepartment ? "Cross-dept " : ""}Bench candidate for ${role.title}`,
      summary: `Nominate ${fullName(best.person)} (${best.person.title} · ${dept}) onto the ${role.title} succession slate (${best.score}% competency fit).`,
      reasoning: best.reasons.length ? best.reasons : ["Strong internal competency alignment across departments."],
      confidence: best.score,
      sources: ["Strategic roles", "Competencies", "9-Box", "Credentials"],
      status: "pending",
      relatedId: role.id,
      suggestion: { personId: best.person.id },
      createdAt: now,
    });
  }

  // 3. Evidence-based performance review / coaching notes for KPI outliers
  let reviewCount = snapshot.ai.filter((i) => i.status === "pending" && i.kind === "review_draft" && i.suggestion?.kind !== "compliance").length;
  for (const person of people) {
    if (reviewCount >= 3) break;
    const personKpis = snapshot.kpis.filter((k) => k.personId === person.id);
    if (!personKpis.length) continue;
    const score = weightedScore(personKpis);
    const reds = personKpis.filter((k) => rag(k) === "red");
    const grade = gradeFromScore(score);
    if (reds.length === 0 && score < 4.3) continue;
    const dedupe = `review_draft:${person.id}:${person.id}`;
    if (existingKeys.has(dedupe)) continue;
    existingKeys.add(dedupe);
    const isCoaching = reds.length > 0;
    created.push({
      id: `ai-rev-${stamp}-${created.length + 1}`,
      kind: "review_draft",
      title: isCoaching
        ? `Coaching check-in draft · ${fullName(person)}`
        : `Recognition & review note · ${fullName(person)}`,
      summary: isCoaching
        ? `${fullName(person)} has ${reds.length} KPI${reds.length === 1 ? "" : "s"} behind target (weighted ${formatScore(score)}/5, ${grade}). Draft check-in agenda ready for manager review.`
        : `${fullName(person)} is tracking at ${formatScore(score)}/5 (${grade}) across ${personKpis.length} KPIs. Evidence-backed appraisal summary ready for manager review.`,
      reasoning: personKpis.slice(0, 3).map(
        (k) => `${k.name}: ${k.actual}/${k.target} ${k.unit} (${rag(k).toUpperCase()}, weight ${k.weight}%)`,
      ),
      confidence: Math.min(94, 72 + personKpis.length * 5),
      sources: ["KPI Ledger", "Appraisals", "Goal Progress"],
      status: "pending",
      relatedId: person.id,
      suggestion: { personId: person.id, kind: isCoaching ? "coaching" : "recognition" },
      createdAt: now,
    });
    reviewCount += 1;
  }

  // 4. Compliance & expiring/missing credential reminders
  let complianceCount = snapshot.ai.filter((i) => i.status === "pending" && i.suggestion?.kind === "compliance").length;
  for (const person of people) {
    if (complianceCount >= 3) break;
    const gaps = credentialGaps(person);
    if (!gaps.length) continue;
    const urgent = gaps.find((g) => g.status === "expired" || g.status === "missing") ?? gaps[0];
    const dedupe = `review_draft:cred-${person.id}:${person.id}`;
    if (existingKeys.has(dedupe)) continue;
    existingKeys.add(dedupe);
    created.push({
      id: `ai-cmp-${stamp}-${created.length + 1}`,
      kind: "review_draft",
      title: `Credential renewal alert · ${fullName(person)}`,
      summary: `${urgent.label} is ${urgent.status}${urgent.expiresOn ? ` (${urgent.expiresOn})` : ""}. Approving sends a renewal reminder to ${fullName(person)}.`,
      reasoning: gaps.map((g) => `${g.label}: ${g.status}${g.expiresOn ? ` (expires ${g.expiresOn})` : ""}`),
      confidence: 92,
      sources: ["Credentials Registry", "Compliance Policy"],
      status: "pending",
      relatedId: `cred-${person.id}`,
      suggestion: { personId: person.id, kind: "compliance", credential: urgent.label },
      createdAt: now,
    });
    complianceCount += 1;
  }

  return created;
}

function firstNameOf(displayName: string): string {
  const clean = String(displayName || "").trim();
  return clean.split(/\s+/)[0] || "there";
}

function greetingForHour(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

function hasWord(q: string, phrases: string[]): boolean {
  return phrases.some((phrase) => {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(q);
  });
}

function asksForSecretsOrCredentials(q: string): boolean {
  return (
    /\b(password|passwd|password hash|secret key|api key|smtp password|imap password|mfa secret|backup code|session token|session cookie|private key|database url|env file|\.env)\b/i.test(
      q,
    ) &&
    !/\b(reset|change|forgot|minimum|length|policy|how to|configure|setup|set up|app password)\b/i.test(q)
  );
}

function asksAboutOtherDashboardsOrCompanies(
  q: string,
  currentOrgName: string,
  otherOrgs: PlatformAccount[],
): boolean {
  if (
    /\b(other compan(?:y|ies)|other org(?:anisation|anization)s?|other tenant|other client|other customer|other people'?s? (?:dashboard|platform|account|workspace|portal|data)|another (?:company|organisation|organization|tenant|user'?s? dashboard|person'?s? dashboard)|someone else'?s? (?:dashboard|account|portal|login|link)|platform admin dashboard|control plane|super admin dashboard|who else uses aegis|list all (?:companies|organisations|organizations|tenants)|all tenants|cross[- ]tenant|friend'?s? (?:dashboard|account|portal))\b/i.test(
      q,
    )
  ) {
    return true;
  }
  const currentLower = currentOrgName.trim().toLowerCase();
  for (const org of otherOrgs) {
    const name = org.name.trim().toLowerCase();
    if (!name || name.length < 3 || name === currentLower) continue;
    if (q.includes(name)) return true;
  }
  return false;
}

function asksPlatformForPrivateEmployeeData(q: string): boolean {
  const asksPrivate = /\b(employee (?:record|salary|salaries|kpi|appraisal|leave|balance|file|email|phone)|staff (?:salary|salaries|kpi|appraisal|leave|record)|who is on leave|leave balance|succession slate|9-box|nine box|appraisal score|personal kpi|private workspace data|show me (?:their|client|company) employees)\b/i.test(
    q,
  );
  const asksBriefing = /\b(brief|summary|overview|health|status|dashboard)\b/i.test(q);
  return asksPrivate && !asksBriefing;
}

function tryCasualConversation(params: {
  q: string;
  raw: string;
  user: SessionUser;
  scopeLabel: string;
  isPlatform: boolean;
  pathname: string;
  history?: AiChatTurn[];
}): AiReply | null {
  const { q, raw, user, scopeLabel, isPlatform, pathname, history } = params;
  const first = firstNameOf(user.displayName);
  const wordCount = raw.split(/\s+/).filter(Boolean).length;

  // 1. Privacy / confidentiality reassurance
  if (
    /\b(confidential|private|privacy|can other|see my chat|isolated|tenant isolation|who can see|spy|other dashboard)\b/i.test(
      q,
    ) &&
    !/\b(other compan|other org|other people'?s? dashboard|another user|someone else)\b/i.test(q)
  ) {
    return {
      topic: "confidentiality",
      text: isPlatform
        ? `Great question, ${first}. This conversation stays strictly scoped to your **Aegis Control Plane** session.\n\n• I can only discuss platform-level operations you have permission to view.\n• Individual employee records, appraisals, leave balances, and succession slates inside client organisations remain completely invisible to me.\n• I never reveal passwords, API keys, or other users' private sessions.`
        : `Completely private, ${first}. This assistant is locked strictly to **${scopeLabel}** and your own role's authorized scope.\n\n• I cannot see or discuss any other company's workspace, the Platform Control Plane, or staff records outside your dashboard scope.\n• Passwords, SMTP/payment keys, and other users' personal portal links are never accessible to me.\n• Your conversation lives only in your active browser session — click **New Chat** anytime to clear it.`,
      followUps: isPlatform
        ? ["Give me an executive briefing", "How's security looking?", "Any open support cases?"]
        : ["Give me an executive briefing", "What should I focus on today?", "Check my security & 2FA"],
    };
  }

  // 2. Greetings (standalone or short conversational hello)
  const isGreeting =
    hasWord(q, [
      "hi", "hello", "hey", "hiya", "howdy", "yo", "sup", "good morning", "good afternoon",
      "good evening", "good day", "morning", "afternoon", "evening", "bonjour", "salut",
      "bonsoir", "akwaaba", "greetings",
    ]) &&
    wordCount <= 7 &&
    !/\b(brief|summary|leave|kpi|succession|org|ticket|support|audit|security|renew|seat|import|smtp|email|2fa|random|staff|people|who)\b/i.test(
      q,
    );

  if (isGreeting) {
    const greet = greetingForHour();
    return {
      topic: "casual",
      text: isPlatform
        ? `${greet}, ${first}! Good to see you on the **${pageLabel(pathname, true)}** view. How's your day going?\n\nWe can chat casually, or I can pull a quick briefing on organisations, renewals, open support tickets, or security posture whenever you're ready.`
        : `${greet}, ${first}! Good to see you in **${scopeLabel}**. How's your day going so far?\n\nFeel free to chat with me naturally like a colleague — ask what needs your attention today, look up someone in your team, prep for a succession review, or just say what's on your mind.`,
      followUps: isPlatform
        ? ["I'm doing great!", "What needs my attention today?", "Give me an executive briefing", "Open support cases"]
        : ["I'm doing great!", "What should I focus on today?", "Give me an executive briefing", "Single points of failure"],
    };
  }

  // 3. Small talk: "How are you?" / "What's up?"
  if (
    hasWord(q, [
      "how are you", "how are u", "how r u", "how's it going", "hows it going",
      "how is your day", "how are things", "what's up", "whats up", "how do you do",
      "comment ça va", "ça va",
    ])
  ) {
    return {
      topic: "casual",
      text: `I'm doing great, ${first} — thanks for asking! Always energized and keeping an eye on **${scopeLabel}** for you.\n\nHow are you holding up today? Anything big on your plate that I can help lighten?`,
      followUps: isPlatform
        ? ["I'm doing well!", "Pretty busy today", "What needs attention right now?", "Executive briefing"]
        : ["I'm doing well!", "Pretty busy today", "What should I focus on first?", "Executive briefing"],
    };
  }

  // 4. Mood / status replies (positive or stressed/busy/tired)
  if (
    hasWord(q, [
      "i'm good", "im good", "i am good", "i'm fine", "im fine", "i am fine",
      "doing well", "doing great", "i'm great", "all good", "not bad", "pretty good",
      "feeling good", "wonderful", "awesome day", "je vais bien",
    ]) &&
    wordCount <= 10
  ) {
    return {
      topic: "casual",
      text: `Love to hear that, ${first}! Since you're in a good groove, want a quick 30-second snapshot of what's happening in **${scopeLabel}**, or is there something specific you want to tackle together?`,
      followUps: isPlatform
        ? ["Give me an executive briefing", "Renewals due soon", "Open support cases"]
        : ["Give me an executive briefing", "What should I focus on today?", "Single points of failure"],
    };
  }

  if (
    hasWord(q, ["busy", "overwhelmed", "stressed", "tired", "swamped", "long day", "hectic", "exhausted"]) &&
    wordCount <= 14
  ) {
    return {
      topic: "casual",
      text: `I hear you, ${first} — days like that can pile up fast. Let's keep things super simple and cut through the noise.\n\nWant me to pull **just the top 2–3 priorities** in **${scopeLabel}** so you don't have to dig through menus?`,
      followUps: isPlatform
        ? ["What needs my attention today?", "Urgent support tickets", "Overdue renewals"]
        : ["What should I focus on today?", "Who needs leave cover?", "Single points of failure"],
    };
  }

  // 5. Identity / "Are you like ChatGPT?" / "Who are you?"
  if (
    hasWord(q, [
      "who are you", "what are you", "what is your name", "whats your name",
      "are you chatgpt", "like chatgpt", "are you ai", "are you a bot", "are you human",
      "what can you do", "help me",
    ]) &&
    wordCount <= 10
  ) {
    return {
      topic: "identity",
      text: isPlatform
        ? `I'm **Ask Aegis AI**, your private conversational assistant for the **Aegis Platform Control Plane**.\n\nYou can talk to me naturally — ask me to summarize organisations, flag overdue renewals, review support tickets, check 2FA & audit security, or walk you through configuring SMTP, payment gateways, and policies. Everything stays strictly confidential to your control-plane scope.`
        : `I'm **Ask Aegis AI**, your private conversational assistant built exclusively for **${scopeLabel}**.\n\nYou can chat with me naturally just like a colleague — ask for a daily briefing, look up any team member or critical role in your scope, analyze succession & KPI trends, check leave coverage, or ask how to use any tool on your dashboard. Everything stays strictly confidential to your workspace.`,
      followUps: isPlatform
        ? ["What needs my attention today?", "How do I configure SMTP?", "Are our chats confidential?"]
        : ["What should I focus on today?", "How does the random selector work?", "Are our chats confidential?"],
    };
  }

  // 6. Gratitude, reactions, and farewells
  if (hasWord(q, ["thank you", "thanks", "thx", "appreciate", "merci", "cheers", "helpful"]) && wordCount <= 10) {
    return {
      topic: "casual",
      text: `Anytime, ${first}! Happy to help. Just ping me whenever you want to check something else or brainstorm a next step.`,
      followUps: isPlatform
        ? ["Executive briefing", "Open support cases"]
        : ["Executive briefing", "What should I focus on today?"],
    };
  }

  if (hasWord(q, ["bye", "goodbye", "see you", "later", "good night", "au revoir", "take care", "signing off"]) && wordCount <= 10) {
    return {
      topic: "casual",
      text: `Take care, ${first}! Wishing you a smooth rest of your day. Remember your session also auto-locks if you step away — I'll be right here whenever you're back.`,
    };
  }

  if (
    hasWord(q, ["ok", "okay", "cool", "awesome", "nice", "great", "got it", "understood", "alright", "haha", "lol", "sounds good", "perfect"]) &&
    wordCount <= 5
  ) {
    const prevTopic = [...(history ?? [])].reverse().find((t) => t.role === "ai" && t.topic)?.topic;
    return {
      topic: prevTopic ?? "casual",
      text: `Glad that helps, ${first}! Want to dive deeper into that, or move on to something else in **${scopeLabel}**?`,
      followUps: isPlatform
        ? ["What should I do next?", "Executive briefing", "Security & failed logins"]
        : ["What should I do next?", "Executive briefing", "Single points of failure"],
    };
  }

  // 7. Conversational follow-up ("tell me more", "what next?", "simplify", "draft a note")
  if (
    hasWord(q, ["tell me more", "elaborate", "what should i do next", "what next", "next step", "simplify", "more detail", "any advice"]) &&
    history &&
    history.length > 0
  ) {
    const lastAiTurn = [...history].reverse().find((t) => t.role === "ai");
    if (lastAiTurn?.topic && lastAiTurn.topic !== "casual") {
      return {
        topic: lastAiTurn.topic,
        text: isPlatform
          ? `Here's a practical next step on **${lastAiTurn.topic}**, ${first}:\n\n• Review the top flagged item directly via the quick link from my last message.\n• If it involves an organisation or renewal, log a note or follow up via Support Desk so there's a clear audit trail.\n• Want me to pull a fresh executive briefing or check security & 2FA posture next?`
          : `Here's a practical next step on **${lastAiTurn.topic}**, ${first}:\n\n• Open the module link above to review the live records directly.\n• If a decision involves succession, leave cover, or performance, use **AutoPilot Inbox** or the **Succession Random Selector** to compare evidence before making the final human approval.\n• Would you like a full dashboard briefing or to look up a specific person or role?`,
        followUps: isPlatform
          ? ["Executive briefing", "Open support cases", "Security & failed logins"]
          : ["Executive briefing", "Single points of failure", "Pending AutoPilot drafts"],
      };
    }
  }

  return null;
}

function answerPlatformQuery(
  snapshot: Snapshot,
  user: SessionUser,
  question: string,
  pathname: string,
  history?: AiChatTurn[],
): AiReply {
  const raw = question.trim();
  const q = raw.toLowerCase();
  const first = firstNameOf(user.displayName);
  const orgs: PlatformAccount[] = snapshot.platformOrgs ?? [];
  const tickets = snapshot.tickets ?? [];
  const openTickets = tickets.filter((t) => t.status !== "closed");
  const account = snapshot.users.find((u) => u.id === user.id);
  const duty = PLATFORM_LABEL[account?.platformRole ?? "super_admin"];
  const cfg = resolvePlatformConfig(snapshot.platformConfig);
  const nowIso = todayIso();
  const soon = addDays(nowIso, 60);
  const lapsed = orgs.filter((o) => o.renewsOn && o.renewsOn < nowIso);
  const dueSoon = orgs.filter((o) => o.renewsOn && o.renewsOn >= nowIso && o.renewsOn <= soon);
  const totalSeats = orgs.reduce((sum, o) => sum + o.seats, 0);
  const usedSeats = orgs.reduce((sum, o) => sum + o.usedSeats, 0);
  const seatPct = totalSeats ? Math.round((usedSeats / totalSeats) * 100) : 0;

  // Strict confidentiality guard 1: never expose secrets/passwords/API keys
  if (asksForSecretsOrCredentials(q)) {
    return {
      topic: "confidentiality",
      confidentialityGuard: true,
      text: `For security and confidentiality, I never display passwords, password hashes, SMTP/IMAP passwords, payment secret keys, MFA secrets, or session tokens.\n\nAll secrets are encrypted at rest with AES-256-GCM and redacted from assistant memory. You can rotate keys safely inside **Platform Settings → Email & SMTP** or **Subscriptions → Payment Gateways**.`,
      links: [
        { label: "Platform Settings", href: "/app/platform/configuration" },
        { label: "Payment Gateways", href: "/app/platform/subscriptions?tab=gateways" },
      ],
      followUps: ["Security & failed logins", "Executive briefing"],
    };
  }

  // Strict confidentiality guard 2: never expose private employee/tenant data inside client workspaces
  if (asksPlatformForPrivateEmployeeData(q)) {
    return {
      topic: "confidentiality",
      confidentialityGuard: true,
      text: `**Confidentiality boundary:** As the Platform Control Plane assistant, I only have visibility into platform-level operations (organisations, plans, seats, support tickets, and platform security).\n\nIndividual employee records, salaries, personal KPIs, leave balances, appraisals, and internal succession slates remain strictly isolated inside each organisation's private workspace — even Platform Admins cannot view them here without consent-gated support access.`,
      links: [{ label: "Support Desk", href: "/app/platform/support" }],
      followUps: ["Executive briefing", "Active & suspended orgs", "Open support cases"],
    };
  }

  // Casual ChatGPT-style conversation
  const casual = tryCasualConversation({
    q,
    raw,
    user,
    scopeLabel: "the Aegis Control Plane",
    isPlatform: true,
    pathname,
    history,
  });
  if (casual) return casual;

  // Daily priorities / "what needs my attention today?"
  if (/focus|priorit|today|need.*attention|what should i do/.test(q)) {
    const priorities: string[] = [];
    if (lapsed.length) priorities.push(`• **${lapsed.length} overdue renewal${lapsed.length === 1 ? "" : "s"}** (${lapsed.slice(0, 2).map((o) => o.name).join(", ")}) — follow up in Subscriptions.`);
    if (openTickets.length) priorities.push(`• **${openTickets.length} open support case${openTickets.length === 1 ? "" : "s"}** — check Support Desk so no customer waits.`);
    if (dueSoon.length) priorities.push(`• **${dueSoon.length} renewal${dueSoon.length === 1 ? "" : "s"} due within 60 days** — send proactive outreach.`);
    const failedLogins = (snapshot.sessions ?? []).filter((s) => s.result === "failed" || s.result === "locked").length;
    if (failedLogins) priorities.push(`• **${failedLogins} failed/locked sign-in alert${failedLogins === 1 ? "" : "s"}** — review in Platform Audit.`);
    return {
      topic: "priorities",
      text: priorities.length
        ? `Here's what I'd focus on first today, ${first}:\n\n${priorities.join("\n")}\n\nEverything else across the control plane looks steady.`
        : `Good news, ${first} — the control plane looks clean right now! No overdue renewals, open urgent tickets, or security alerts demanding immediate action.`,
      links: [
        { label: "Subscriptions", href: "/app/platform/subscriptions" },
        { label: "Support Desk", href: "/app/platform/support" },
      ],
      followUps: ["Executive briefing", "Security & failed logins", "Active & suspended orgs"],
    };
  }

  // Practical how-to help for platform admins (SMTP, payment gateways, idle timeout)
  if (/smtp|email config|godaddy|namecheap|gmail|payment gateway|paystack|rushpay|stripe|paypal|flutterwave/.test(q)) {
    return {
      topic: "configuration",
      text: `You can configure both right from your Platform Console, ${first}:\n\n• **Email & SMTP:** Open **Configuration → Email & SMTP** and click **Open Setup Guide** for step-by-step instructions for GoDaddy, Namecheap, cPanel, Google Workspace, Microsoft 365, Zoho, or free Gmail/Outlook/Yahoo/iCloud — with one-click Auto-Fill.\n• **Payment Gateways:** Open **Subscriptions → Payment Gateways** and expand the setup guide inside RushPay, Paystack, Stripe, PayPal, or Flutterwave for exact API key & webhook steps.`,
      links: [
        { label: "Email & SMTP", href: "/app/platform/configuration?tab=email" },
        { label: "Payment Gateways", href: "/app/platform/subscriptions?tab=gateways" },
      ],
      followUps: ["Session & retention policy", "Executive briefing"],
    };
  }

  // Check if user is asking about a specific registered organisation by name
  const matchedOrg = [...orgs]
    .sort((a, b) => b.name.length - a.name.length)
    .find((o) => o.name.trim().length > 2 && q.includes(o.name.toLowerCase()));
  if (matchedOrg) {
    const pct = matchedOrg.seats ? Math.round((matchedOrg.usedSeats / matchedOrg.seats) * 100) : 0;
    const regions = (matchedOrg.units ?? []).filter((u) => u.kind === "region").length;
    const branches = (matchedOrg.units ?? []).filter((u) => u.kind === "branch" || u.kind === "office").length;
    const orgTickets = openTickets.filter((t) => t.orgId === matchedOrg.id);
    return {
      text: [
        `${matchedOrg.name} (${matchedOrg.industry}, ${matchedOrg.country})`,
        `• Status: ${matchedOrg.status} · Plan: ${matchedOrg.plan}`,
        `• Seats: ${matchedOrg.usedSeats}/${matchedOrg.seats} (${pct}% used) · Renews: ${matchedOrg.renewsOn || "Not set"}`,
        `• Structure: ${regions} regions, ${branches} branches, ${(matchedOrg.units ?? []).length} total units`,
        `• Open support cases: ${orgTickets.length}`,
        `Privacy boundary: employee records stay isolated inside ${matchedOrg.name}'s workspace.`,
      ].join("\n"),
      links: [
        { label: "Open Organisations", href: `/app/platform/organisations?org=${matchedOrg.id}` },
        { label: "View Structure", href: `/app/platform/network#${matchedOrg.id}` },
      ],
      followUps: ["Renewals due soon", "Open support cases", "Executive briefing"],
    };
  }

  // Executive briefing / page analysis / overview
  if (/brief|summary|overview|health|status|attention|explain|this page|dashboard/.test(q)) {
    const activeCount = orgs.filter((o) => o.status === "active").length;
    const suspendedCount = orgs.filter((o) => o.status === "suspended").length;
    const pendingCount = orgs.filter((o) => o.status === "pending").length;
    const failedLogins = (snapshot.sessions ?? []).filter((s) => s.result === "failed" || s.result === "locked").length;
    return {
      text: [
        `Platform Executive Briefing (${pageLabel(pathname, true)}):`,
        `• Organisations: ${orgs.length} registered (${activeCount} active, ${pendingCount} pending, ${suspendedCount} suspended).`,
        `• Capacity: ${usedSeats.toLocaleString()} / ${totalSeats.toLocaleString()} seats in use (${seatPct}%).`,
        `• Renewals: ${lapsed.length} overdue, ${dueSoon.length} due within 60 days.`,
        `• Support: ${openTickets.length} open case${openTickets.length === 1 ? "" : "s"} out of ${tickets.length} total.`,
        `• Security: ${snapshot.audit.length} audit entries logged, ${failedLogins} failed/locked sign-in attempt${failedLogins === 1 ? "" : "s"}.`,
      ].join("\n"),
      links: [
        { label: "Platform Reports", href: "/app/platform/reports" },
        { label: "Audit Logs", href: "/app/platform/audit" },
      ],
      followUps: ["Renewals due soon", "Open support cases", "Security & failed logins"],
    };
  }

  if (/support|ticket|case|help|urgent|response/.test(q)) {
    if (!hasPlatformPermission(account, "platform.support.chat")) {
      return {
        topic: "confidentiality",
        confidentialityGuard: true,
        text: `Your current platform role (${duty}) does not include Support Desk access, so I keep support ticket contents confidential.`,
        followUps: ["Executive briefing", "Security & failed logins"],
      };
    }
    if (!openTickets.length) {
      return {
        text: `The support queue is clear (${tickets.length} total historical case${tickets.length === 1 ? "" : "s"}, 0 open). New messages from workspace users trigger live notifications automatically.`,
        links: [{ label: "Open Support Desk", href: "/app/platform/support" }],
        followUps: ["Executive briefing", "Active & suspended orgs"],
      };
    }
    const urgent = openTickets.filter((t) => t.priority === "urgent" || t.priority === "high");
    const lines = openTickets.slice(0, 4).map((t) => {
      const orgLabel = orgs.find((o) => o.id === t.orgId)?.name ?? t.createdByName ?? t.orgId;
      return `• [${(t.priority ?? "normal").toUpperCase()} · ${t.status}] ${orgLabel}: "${t.subject}" (${t.messages?.length ?? 0} replies)`;
    });
    return {
      text: [
        `${openTickets.length} open support case${openTickets.length === 1 ? "" : "s"} (${urgent.length} high/urgent):`,
        ...lines,
      ].join("\n"),
      links: [{ label: "Reply in Support Desk", href: "/app/platform/support" }],
      followUps: ["Executive briefing", "Active & suspended orgs"],
    };
  }

  if (/renew|overdue|lapsed|subscription|plan|seat|capacity|utilisation|utilization|usage/.test(q)) {
    const highUsage = orgs.filter((o) => o.seats > 0 && o.usedSeats / o.seats >= 0.85);
    const standard = orgs.filter((o) => o.plan === "standard").length;
    const premium = orgs.filter((o) => o.plan === "premium").length;
    const comprehensive = orgs.filter((o) => o.plan === "comprehensive").length;
    const lines = [
      `Subscription & Seat Summary:`,
      `• Seats: ${usedSeats.toLocaleString()} / ${totalSeats.toLocaleString()} (${seatPct}% utilised).`,
      `• Plans: ${comprehensive} Comprehensive, ${premium} Premium, ${standard} Standard.`,
      lapsed.length ? `• Overdue renewals (${lapsed.length}): ${lapsed.map((o) => `${o.name} (${o.renewsOn})`).join(", ")}.` : "• Overdue renewals: None.",
      dueSoon.length ? `• Due within 60 days (${dueSoon.length}): ${dueSoon.map((o) => `${o.name} (${o.renewsOn})`).join(", ")}.` : "• Due within 60 days: None.",
      highUsage.length ? `• Near capacity (≥85%): ${highUsage.map((o) => `${o.name} (${Math.round((o.usedSeats / o.seats) * 100)}%)`).join(", ")}.` : "• Capacity pressure: All organisations have comfortable seat headroom.",
    ];
    return {
      text: lines.join("\n"),
      links: [
        { label: "Subscriptions", href: "/app/platform/subscriptions" },
        { label: "Usage Analytics", href: "/app/platform/usage" },
      ],
      followUps: ["Active & suspended orgs", "Executive briefing"],
    };
  }

  if (/region|branch|structure|network|tree|unit/.test(q)) {
    if (!orgs.length) {
      return {
        text: "No organisations are registered yet. Once organisations onboard, their region and branch structures will appear in Network & Structure.",
        links: [{ label: "Structure & Network", href: "/app/platform/network" }],
      };
    }
    const lines = orgs.slice(0, 6).map((org) => {
      const regions = (org.units ?? []).filter((u) => u.kind === "region").length;
      const branches = (org.units ?? []).filter((u) => u.kind === "branch" || u.kind === "office").length;
      return `• ${org.name}: ${regions} region${regions === 1 ? "" : "s"}, ${branches} branch${branches === 1 ? "" : "es"} (${(org.units ?? []).length} total units)`;
    });
    return {
      text: ["Organisation Structures:", ...lines, "Employee records stay strictly inside each organisation's workspace."].join("\n"),
      links: [{ label: "Open Structure", href: "/app/platform/network" }],
      followUps: ["Active & suspended orgs", "Seat capacity summary"],
    };
  }

  if (/org|tenant|institution|compan|industry|sector|suspend|pending/.test(q)) {
    if (!orgs.length) {
      return {
        text: "0 organisations are currently registered. New company or institution accounts created on /register appear here immediately.",
        links: [{ label: "Open Organisations", href: "/app/platform/organisations" }],
      };
    }
    const active = orgs.filter((o) => o.status === "active").length;
    const pending = orgs.filter((o) => o.status === "pending").length;
    const suspended = orgs.filter((o) => o.status === "suspended").length;
    const byIndustry = new Map<string, number>();
    for (const o of orgs) byIndustry.set(o.industry || "Other", (byIndustry.get(o.industry || "Other") ?? 0) + 1);
    const mix = [...byIndustry.entries()].map(([k, v]) => `${k} (${v})`).join(", ");
    return {
      text: [
        `${orgs.length} registered organisation${orgs.length === 1 ? "" : "s"}: ${active} active, ${pending} pending, ${suspended} suspended.`,
        `• Industries: ${mix}.`,
        `• Registered list: ${orgs.slice(0, 6).map((o) => o.name).join(", ")}${orgs.length > 6 ? ` (+${orgs.length - 6} more)` : ""}.`,
        "Tip: Ask about any organisation by name for its seats, structure, and ticket status.",
      ].join("\n"),
      links: [{ label: "Manage Organisations", href: "/app/platform/organisations" }],
      followUps: ["Renewals due soon", "Organisation structures"],
    };
  }

  if (/security|audit|log|fail|lock|2fa|mfa|staff|admin/.test(q)) {
    if (!hasPlatformPermission(account, "platform.audit") && !hasPlatformPermission(account, "platform.config")) {
      return {
        topic: "confidentiality",
        confidentialityGuard: true,
        text: `Your current platform role (${duty}) does not include Audit & Security Log permissions, so those logs remain confidential.`,
        followUps: ["Executive briefing", "Open support cases"],
      };
    }
    const staff = snapshot.users.filter((u) => Boolean(u.platformRole) && !u.blocked);
    const mfaOn = staff.filter((u) => u.mfaEnabled).length;
    const failed = (snapshot.sessions ?? []).filter((s) => s.result === "failed" || s.result === "locked");
    const recent = [...snapshot.audit].slice(-3).reverse();
    return {
      text: [
        `Security & Audit Posture:`,
        `• Platform Staff: ${staff.length} active, ${mfaOn}/${staff.length} using authenticator 2FA.`,
        `• Sign-in Alerts: ${failed.length} failed or locked sign-in event${failed.length === 1 ? "" : "s"} recorded.`,
        `• Audit Trail: ${snapshot.audit.length} hash-chained event${snapshot.audit.length === 1 ? "" : "s"}.`,
        ...(recent.length ? ["• Latest events:", ...recent.map((e) => `  – ${e.action} by ${e.actor} (${e.entity})`)] : []),
      ].join("\n"),
      links: [
        { label: "Audit Logs", href: "/app/platform/audit" },
        { label: "2FA & Configuration", href: "/app/platform/configuration#authenticator" },
      ],
      followUps: ["Session & retention policy", "Executive briefing"],
    };
  }

  if (/config|session|retention|maintenance|policy|idle|timeout|logout/.test(q)) {
    return {
      topic: "configuration",
      text: [
        `Platform Configuration:`,
        `• Session timeout: ${cfg.sessionMinutes} minutes · Inactivity auto-logout: ${cfg.idleTimeoutMinutes} minutes.`,
        `• Audit & data retention: ${cfg.retentionYears} years.`,
        `• Failed login lockout: ${cfg.maxFailedLoginAttempts} attempts → ${cfg.lockoutMinutes} min lock.`,
        `• Export boundary: ${cfg.exportRole}`,
        `• Maintenance notice: ${cfg.maintenanceNote || "None posted (System Online)."}`,
      ].join("\n"),
      links: [{ label: "Open Configuration", href: "/app/platform/configuration" }],
      followUps: ["2FA adoption", "Executive briefing"],
    };
  }

  return {
    topic: "general",
    text: `Hey ${first} — I'm right here on your **${pageLabel(pathname, true)}** view (${duty}). I didn't quite catch which part of the control plane you'd like to inspect, so feel free to rephrase naturally!\n\nI can help with:\n• An executive briefing or today's top priorities\n• Any registered organisation by name (seats, plan, structure, tickets)\n• Overdue renewals, subscriptions & payment gateways\n• Open support cases, 2FA security, SMTP setup & audit logs\n\n*(Confidentiality: client employee records stay strictly isolated inside each organisation's private workspace.)*`,
    links: [
      { label: "Platform Reports", href: "/app/platform/reports" },
      { label: "Organisations", href: "/app/platform/organisations" },
    ],
    followUps: ["What needs my attention today?", "Executive briefing", "Renewals due soon", "Open support cases"],
  };
}

/**
 * Context-aware conversational AI Assistant engine for both Platform Admin and Workspace dashboards.
 * Enforces strict per-dashboard confidentiality and cross-tenant isolation.
 */
export function answerAssistantQuery(
  snapshot: Snapshot,
  user: SessionUser,
  question: string,
  pathname = "/app",
  terms?: { kpi?: string; leave?: string; successor?: string; employees?: string },
  history?: AiChatTurn[],
): AiReply {
  if (user.role === "super_admin") {
    return answerPlatformQuery(snapshot, user, question, pathname, history);
  }

  const raw = question.trim();
  const q = raw.toLowerCase();
  const first = firstNameOf(user.displayName);
  const kpiWord = terms?.kpi ?? "KPI";
  const leaveWord = terms?.leave ?? "Leave";
  const people = peopleInScope(snapshot, user).filter((p) => p.status !== "separated");
  const allActivePeople = snapshot.people.filter((p) => p.status !== "separated");
  const roles = rolesInScope(snapshot, user);
  const me = snapshot.people.find((p) => p.id === user.personId);
  const account = snapshot.users.find((u) => u.id === user.id);
  const portal = account?.portalCode ? `/portal/${account.portalCode}` : "";
  const orgName = snapshot.tenant.brand?.brandName || snapshot.tenant.name;
  const openLeave = snapshot.requests.filter(
    (r) => people.some((p) => p.id === r.personId) && OPEN_LEAVE_STATUSES.has(r.status),
  );
  const kpis = snapshot.kpis.filter((k) => people.some((p) => p.id === k.personId));
  const health = successionHealth(roles);
  const pendingAi = snapshot.ai.filter((i) => i.status === "pending");

  // STRICT CONFIDENTIALITY GUARD 1: Block secrets, passwords, API keys, or other users' portal links
  if (asksForSecretsOrCredentials(q)) {
    return {
      topic: "confidentiality",
      confidentialityGuard: true,
      text: `For your security, I can never reveal passwords, password hashes, SMTP/IMAP passwords, MFA secrets, backup codes, or session tokens.\n\nIf you need to update your own password or 2FA authenticator, you can do that safely inside **Settings → Profile / Security & 2FA**.`,
      links: [{ label: "Security & 2FA", href: "/app/settings?tab=security" }],
      followUps: ["2FA & security status", "Executive briefing"],
    };
  }

  // STRICT CONFIDENTIALITY GUARD 2: Block cross-company, cross-platform, or other users' dashboard inquiries
  if (asksAboutOtherDashboardsOrCompanies(q, orgName, snapshot.platformOrgs ?? [])) {
    return {
      topic: "confidentiality",
      confidentialityGuard: true,
      text: `**Confidentiality boundary:** I can only answer questions about **${orgName}** — your own dashboard and authorized scope.\n\nI cannot access, confirm, or share any information about other companies, other people's dashboards, other users' unique portal links, or the Platform Control Plane. Every workspace on Aegis is strictly isolated.`,
      followUps: ["What should I focus on today?", "Executive briefing", "Are our chats confidential?"],
    };
  }

  // Casual ChatGPT-style conversation (greetings, small talk, empathy, follow-ups)
  const casual = tryCasualConversation({
    q,
    raw,
    user,
    scopeLabel: orgName,
    isPlatform: false,
    pathname,
    history,
  });
  if (casual) return casual;

  // Daily priorities / board prep / "what should I focus on today?"
  if (/focus|priorit|today|board meeting|prep|prepare|what should i do/.test(q)) {
    const items: string[] = [];
    if (user.role === "employee") {
      items.push(`• Check your **${leaveWord} balances** and any open requests (${openLeave.length} active).`);
      items.push(`• Review your **${kpiWord} score** and readiness development goals.`);
      if (!account?.mfaEnabled) items.push(`• Enable **Authenticator 2FA** in Settings to keep your personal portal protected.`);
    } else {
      if (health.failures.length > 0 && can(user.role, "succession.view")) {
        items.push(`• **${health.failures.length} single point${health.failures.length === 1 ? "" : "s"} of failure** in critical positions — review top candidates or run the **Random Selector** in Succession.`);
      }
      const uncovered = openLeave.filter((r) => !r.relieverId);
      if (uncovered.length > 0) {
        items.push(`• **${uncovered.length} open ${leaveWord.toLowerCase()} request${uncovered.length === 1 ? "" : "s"}** need reliever cover.`);
      }
      const flaggedCreds = people.flatMap((p) => credentialGaps(p));
      if (flaggedCreds.length > 0) {
        items.push(`• **${flaggedCreds.length} flagged credential${flaggedCreds.length === 1 ? "" : "s"}** require renewal attention.`);
      }
      if (pendingAi.length > 0 && can(user.role, "ai.review")) {
        items.push(`• **${pendingAi.length} AutoPilot draft${pendingAi.length === 1 ? "" : "s"}** ready for your approval in Inbox.`);
      }
    }
    return {
      topic: "priorities",
      text: items.length
        ? `Here's what I'd prioritize today in **${orgName}**, ${first}:\n\n${items.join("\n")}\n\nWant me to walk through any of these one by one?`
        : `Everything in **${orgName}** looks calm and well-covered right now, ${first}! No urgent gaps or overdue queues in your scope.`,
      links: [
        ...(can(user.role, "succession.view") ? [{ label: "Succession", href: "/app/succession" }] : []),
        { label: "Leave Desk", href: "/app/leave" },
        ...(can(user.role, "ai.review") ? [{ label: "AutoPilot Inbox", href: "/app/inbox" }] : []),
      ],
      followUps: user.role === "employee"
        ? ["My leave balances", "My KPI score", "My readiness & career"]
        : ["Single points of failure", "Who needs leave cover?", "Executive briefing"],
    };
  }

  // Practical how-to coaching for workspace features
  if (/random selector|tie[- ]?breaker|import employee|drag.*drop|smtp|email setup|godaddy|namecheap|gmail|idle|auto[- ]?logout/.test(q)) {
    if (/random selector|tie[- ]?breaker/.test(q)) {
      return {
        topic: "succession",
        text: `Here's how the **Succession Random Selector** works in **${orgName}**, ${first}:\n\n1. Open **Succession** and select any critical role.\n2. Choose your candidate pool: **All AI Shortlist**, **Board-Picked Finalists** (check only the people the board shortlisted), or **Performance & Analysis Criteria** (filter by composite score, KPIs, readiness, or clean credentials).\n3. Pick your draw mode: **Fair Random (1/N equal odds)** for an impartial board tie-breaker, **AI-Weighted Random**, or **AI Top Pick**, then click **Run Random Selector**.`,
        links: [{ label: "Open Succession", href: "/app/succession" }],
        followUps: ["Single points of failure", "Executive briefing"],
      };
    }
    if (/import employee|drag.*drop/.test(q)) {
      return {
        topic: "people",
        text: `To import staff into **${orgName}**, ${first}:\n\n• Go to **Employees** and drag & drop any CSV, Excel (.xlsx), TSV, ODS, DOCX table, or JSON file onto the upload box.\n• The dynamic parser maps columns automatically even if your headers don't match the template.\n• When you click **Add to directory**, the system compares each row against existing staff — skipping genuine duplicates while adding everyone else.`,
        links: [{ label: "Employee Directory", href: "/app/people" }],
        followUps: ["Headcount by unit", "Executive briefing"],
      };
    }
    if (/smtp|email setup|godaddy|namecheap|gmail/.test(q)) {
      return {
        topic: "configuration",
        text: `You can configure **${orgName}**'s dedicated email under **Settings → Email & SMTP**:\n\n• Use **Quick Gmail Setup** if you don't own a custom domain.\n• Or open **Step-by-Step Instructions** for exact GoDaddy, Namecheap, cPanel, Google Workspace, Microsoft 365, Zoho, Yahoo, or iCloud guides with one-click Auto-Fill.\n• Your SMTP/IMAP credentials are encrypted with AES-256-GCM and isolated strictly to **${orgName}**.`,
        links: [{ label: "Email & SMTP Settings", href: "/app/settings?tab=email" }],
        followUps: ["2FA & security status", "Executive briefing"],
      };
    }
    if (/idle|auto[- ]?logout/.test(q)) {
      return {
        topic: "security",
        text: `Aegis automatically protects unattended dashboards: if you step away without signing out, you'll get a countdown warning and then be signed out cleanly back to your own login link (${portal || "/login"}).`,
        links: [{ label: "Security & 2FA", href: "/app/settings?tab=security" }],
        followUps: ["My portal link", "Executive briefing"],
      };
    }
  }

  // Task activity lookup strictly scoped to this dashboard
  if (/\btask|\bassignment|\bassigned|\bto-?do|\boverdue task|\bmark.*done/.test(q)) {
    const scopedIds = new Set(people.map((p) => p.id));
    const myTasks = user.personId
      ? (snapshot.tasks ?? []).filter((t) => t.assigneePersonId === user.personId)
      : [];
    const scopedTasks = (snapshot.tasks ?? []).filter(
      (t) => t.assignedByUserId === user.id || scopedIds.has(t.assigneePersonId),
    );
    const activeSet = user.role === "employee" || /\bmy task/.test(q) ? myTasks : scopedTasks;
    const completed = activeSet.filter((t) => t.status === "completed");
    const open = activeSet.filter((t) => t.status !== "completed");
    const nowIso = todayIso();
    const overdue = open.filter((t) => Boolean(t.dueDate && t.dueDate < nowIso));
    const onTimeDone = completed.filter((t) => t.onTime !== false).length;
    const rate = activeSet.length ? Math.round((completed.length / activeSet.length) * 100) : 0;
    const topLines = open.slice(0, 4).map((t) => {
      const who = snapshot.people.find((p) => p.id === t.assigneePersonId);
      return `• **${t.title}** — ${fullName(who)} (${t.status.replace("_", " ")}${t.dueDate ? `, due ${t.dueDate}` : ""})`;
    });
    return {
      topic: "tasks",
      text: activeSet.length
        ? [
            `Here is the live task snapshot for **${orgName}**, ${first}:`,
            `• Total tracked: **${activeSet.length}** · Open: **${open.length}** · Completed: **${completed.length}** (${rate}%)${overdue.length ? ` · Overdue: **${overdue.length}**` : ""}`,
            completed.length ? `• On-time delivery: **${Math.round((onTimeDone / completed.length) * 100)}%** — automatically feeding AI succession & talent scoring.` : "",
            topLines.length ? `\n**Open tasks:**\n${topLines.join("\n")}` : "\nAll tracked tasks are completed!",
          ].filter(Boolean).join("\n")
        : `No tasks have been assigned in your scope yet, ${first}. Superiors can assign tasks under **Tasks & Assignments**, and every completed task automatically builds real evidence for succession planning and talent reviews.`,
      links: [{ label: "Open Tasks & Assignments", href: "/app/tasks" }],
      followUps: ["Executive briefing", "Recommend top successors", "KPI performance summary"],
    };
  }

  // STRICT CONFIDENTIALITY GUARD 3: If user asks by name about a colleague OUTSIDE their authorized scope, refuse without leaking data!
  const outOfScopePerson = allActivePeople
    .filter((p) => !people.some((inScope) => inScope.id === p.id))
    .sort((a, b) => fullName(b).length - fullName(a).length)
    .find((p) => {
      const fn = fullName(p).toLowerCase();
      const firstP = p.firstName.toLowerCase();
      const lastP = p.lastName.toLowerCase();
      return q.includes(fn) || (firstP.length >= 3 && lastP.length >= 3 && q.includes(firstP) && q.includes(lastP));
    });
  if (outOfScopePerson) {
    return {
      topic: "confidentiality",
      confidentialityGuard: true,
      text: `**Confidentiality boundary:** That person's dashboard records are outside your authorized reporting scope in **${orgName}**.\n\nI can only share information about people within your own role's scope${user.role === "employee" ? " (your own personal dashboard)" : ""}.`,
      followUps: user.role === "employee"
        ? ["My leave balances", "My KPI score", "My readiness & career"]
        : ["Who is in my scope?", "Executive briefing"],
    };
  }

  // 1. Direct person lookup by full name or distinctive surname/first name
  const mentionedPerson = [...people]
    .sort((a, b) => fullName(b).length - fullName(a).length)
    .find((p) => {
      const fn = fullName(p).toLowerCase();
      const first = p.firstName.toLowerCase();
      const last = p.lastName.toLowerCase();
      return q.includes(fn) || (first.length >= 3 && last.length >= 3 && q.includes(first) && q.includes(last));
    });
  if (mentionedPerson) {
    const unit = snapshot.units.find((u) => u.id === mentionedPerson.unitId);
    const supervisor = snapshot.people.find((p) => p.id === mentionedPerson.supervisorId);
    const pKpis = snapshot.kpis.filter((k) => k.personId === mentionedPerson.id);
    const pScore = pKpis.length ? `${formatScore(weightedScore(pKpis))}/5 (${gradeFromScore(weightedScore(pKpis))})` : "No KPIs recorded";
    const pTasks = (snapshot.tasks ?? []).filter((t) => t.assigneePersonId === mentionedPerson.id);
    const pTasksDone = pTasks.filter((t) => t.status === "completed").length;
    const gaps = credentialGaps(mentionedPerson);
    const pLeave = snapshot.requests.filter((r) => r.personId === mentionedPerson.id && OPEN_LEAVE_STATUSES.has(r.status));
    const reports = people.filter((p) => p.supervisorId === mentionedPerson.id);
    return {
      text: [
        `${fullName(mentionedPerson)} — ${mentionedPerson.title} (${mentionedPerson.staffId})`,
        `• Unit: ${unit?.name ?? orgName} · Status: ${mentionedPerson.status} · Hired: ${mentionedPerson.hiredOn}`,
        `• Email: ${mentionedPerson.email}${mentionedPerson.phone ? ` · Phone: ${mentionedPerson.phone}` : ""}`,
        `• Reports to: ${supervisor ? fullName(supervisor) : "Unassigned"} · Direct reports: ${reports.length}`,
        `• Tasks: ${pTasks.length ? `${pTasksDone}/${pTasks.length} completed` : "No tasks assigned yet"}`,
        `• ${kpiWord} score: ${pScore} (${pKpis.length} KPIs)`,
        `• Credentials: ${gaps.length ? `${gaps.length} flagged (${gaps.map((g) => `${g.label}: ${g.status}`).join(", ")})` : "All valid / none flagged"}`,
        `• Active leave requests: ${pLeave.length}`,
      ].join("\n"),
      links: [
        { label: "Employee Directory", href: "/app/people" },
        { label: "Performance", href: "/app/performance" },
      ],
      followUps: ["Executive briefing", "Flagged credentials", "Open leave queue"],
    };
  }

  // 2. Direct critical role lookup by title
  const mentionedRole = can(user.role, "succession.view")
    ? [...roles]
        .sort((a, b) => b.title.length - a.title.length)
        .find((r) => r.title.length > 3 && q.includes(r.title.toLowerCase()))
    : undefined;
  if (mentionedRole) {
    const holder = snapshot.people.find((p) => p.id === mentionedRole.holderId);
    const matches = matchSuccessor(snapshot, mentionedRole).slice(0, 3);
    const bench = mentionedRole.successors.map((s) => {
      const p = snapshot.people.find((row) => row.id === s.personId);
      return `${fullName(p)} (${s.readiness.replaceAll("_", " ")})`;
    });
    return {
      text: [
        `Critical Position: ${mentionedRole.title} (Risk ${mentionedRole.impact * mentionedRole.vacancy}/25)`,
        `• Current holder: ${holder ? fullName(holder) : "Vacant chair"}`,
        `• Current bench (${bench.length}): ${bench.length ? bench.join(", ") : "None assigned"}`,
        matches.length
          ? `• AutoPilot top candidate matches:\n${matches.map((m) => `  – ${fullName(m.person)} (${m.score}% fit): ${m.reasons[0] ?? "Strong match"}`).join("\n")}`
          : "• Add more employees to compute candidate matches.",
        "Governance: Naming a successor always requires human approval.",
      ].join("\n"),
      links: [{ label: "Open Succession", href: "/app/succession" }],
      followUps: ["Single points of failure", "Pending AutoPilot drafts"],
    };
  }

  // 3. Getting started / onboarding help
  if (/get started|getting started|setup|onboard|empty|first step/.test(q)) {
    return {
      text: [
        `Getting started with ${orgName} on Aegis:`,
        `1. Add or import your employees (CSV/Excel) in the Employee Directory (${people.length} currently on record).`,
        `2. Build your departments or branches in Organisation Structure (${snapshot.units.filter((u) => !u.archived).length} active units).`,
        `3. Define critical positions & succession slates (${roles.length} positions configured).`,
        `4. Open AutoPilot Inbox and click "Run AutoPilot Scan" to generate coverage, successor, and review drafts.`,
      ].join("\n"),
      links: [
        { label: "Import Employees", href: "/app/people" },
        { label: "Organisation Structure", href: "/app/org" },
        { label: "AutoPilot Inbox", href: "/app/inbox" },
      ],
      followUps: ["Executive briefing", "What can AutoPilot do?"],
    };
  }

  // 4. Executive briefing / summary / analyze this dashboard
  if (/brief|summary|overview|health|status|attention|explain|this page|dashboard/.test(q)) {
    const scoreText = kpis.length ? `${formatScore(weightedScore(kpis))}/5.0 (${gradeFromScore(weightedScore(kpis))})` : "No KPIs recorded yet";
    const flaggedCreds = people.flatMap((p) => credentialGaps(p));
    const lines = [
      `${orgName} Executive Briefing (${pageLabel(pathname, false)}):`,
      `• Workforce in scope: ${people.length} active ${people.length === 1 ? "employee" : "employees"}.`,
      `• Performance: ${scoreText} across ${kpis.length} KPI${kpis.length === 1 ? "" : "s"}.`,
      can(user.role, "succession.view")
        ? `• Succession: ${health.coverage}% ready-now coverage across ${health.critical} critical chair${health.critical === 1 ? "" : "s"} (${health.failures.length} single point${health.failures.length === 1 ? "" : "s"} of failure).`
        : "• Succession: View your personal readiness and development goals under Career & Readiness.",
      `• ${leaveWord}: ${openLeave.length} open request${openLeave.length === 1 ? "" : "s"} (${openLeave.filter((r) => !r.relieverId).length} awaiting reliever cover).`,
      `• Compliance: ${flaggedCreds.length} flagged credential${flaggedCreds.length === 1 ? "" : "s"}.`,
      can(user.role, "ai.review")
        ? `• AutoPilot: ${pendingAi.length} draft${pendingAi.length === 1 ? "" : "s"} waiting for human review.`
        : null,
    ].filter(Boolean) as string[];
    return {
      text: lines.join("\n"),
      links: [
        { label: "Reports", href: "/app/reports" },
        ...(can(user.role, "ai.review") ? [{ label: "AutoPilot Inbox", href: "/app/inbox" }] : []),
      ],
      followUps: user.role === "employee"
        ? ["My leave balances", "My KPI score", "My portal link"]
        : ["Single points of failure", "Open leave queue", "Flagged credentials"],
    };
  }

  // 5. Leave coverage & balances & queue
  if (/cover|reliever|leave|balance|congé|absence|queue|away|blackout/.test(q)) {
    if (/cover|reliever/.test(q) && user.role !== "employee") {
      const uncovered = openLeave.filter((r) => !r.relieverId);
      if (!uncovered.length) {
        return {
          text: openLeave.length
            ? `All ${openLeave.length} open leave request${openLeave.length === 1 ? "" : "s"} already have a reliever assigned.`
            : "There are no open leave requests needing coverage right now.",
          links: [{ label: "Leave Desk", href: "/app/leave" }],
        };
      }
      const lines = uncovered.slice(0, 4).map((req) => {
        const owner = snapshot.people.find((p) => p.id === req.personId);
        const match = owner ? suggestCoverage(snapshot, owner, req.start, req.end)[0] : undefined;
        return `• ${fullName(owner)} (${req.typeKey}, ${req.start} → ${req.end}): ${match ? `suggested cover ${match.name} (${match.confidence}% confidence)` : "no eligible cover found in roster"}`;
      });
      return {
        text: ["Open Leave Requests Needing Cover:", ...lines, "AutoPilot can draft these in Inbox; a human still approves every reliever."].join("\n"),
        links: [
          { label: "Leave Desk", href: "/app/leave" },
          ...(can(user.role, "ai.review") ? [{ label: "AutoPilot Inbox", href: "/app/inbox" }] : []),
        ],
        followUps: ["Open leave queue", "Pending AutoPilot drafts"],
      };
    }

    if (/queue|pending|open/.test(q) && user.role !== "employee") {
      if (!openLeave.length) {
        return {
          text: "The leave approval queue is clear — no open requests in your scope.",
          links: [{ label: "Leave Desk", href: "/app/leave" }],
        };
      }
      const lines = openLeave.slice(0, 5).map((r) => {
        const owner = snapshot.people.find((p) => p.id === r.personId);
        const step = r.steps.find((s) => !s.decision);
        const holder = snapshot.people.find((p) => p.id === step?.assigneeId);
        return `• ${fullName(owner)} — ${r.typeKey} (${r.days}d, ${r.start} → ${r.end}) · ${holder ? `with ${fullName(holder)}` : r.status.replaceAll("_", " ")}`;
      });
      return {
        text: [`${openLeave.length} active leave request${openLeave.length === 1 ? "" : "s"} in scope:`, ...lines].join("\n"),
        links: [{ label: "Open Leave Desk", href: "/app/leave" }],
        followUps: ["Who needs leave cover?", "Executive briefing"],
      };
    }

    if (!me) {
      return {
        text: `This administrator account has no personal staff record, so there is no individual leave balance. Open requests in your workspace: ${openLeave.length}.`,
        links: [{ label: "Open Leave Desk", href: "/app/leave" }],
        followUps: ["Open leave queue", "Who needs leave cover?"],
      };
    }
    const year = new Date().getUTCFullYear();
    const lines = snapshot.leaveTypes.slice(0, 5).map((type) => {
      const row = snapshot.balances.find((b) => b.personId === me.id && b.typeKey === type.key && (b.year === year || b.year === 2026));
      const days = closingBalance({
        type,
        hiredOn: me.hiredOn,
        year: row?.year ?? year,
        asOf: todayIso(),
        opening: row?.opening ?? 0,
        carried: row?.carried ?? 0,
        used: row?.used ?? 0,
        encashed: row?.encashed ?? 0,
      });
      return `• ${type.name}: ${days} day${days === 1 ? "" : "s"} remaining`;
    });
    return {
      text: [
        `Leave balances for ${fullName(me)}:`,
        ...lines,
        `Open leave requests in view: ${openLeave.length}. A human approver decides every request.`,
      ].join("\n"),
      links: [{ label: "Request / Track Leave", href: "/app/leave" }],
      followUps: ["My KPI score", "Executive briefing"],
    };
  }

  // 6. Succession, single points of failure, candidate recommendations
  if (/succession|successor|bench|single point|spof|chair|relève|risk|readiness|career/.test(q)) {
    if (!can(user.role, "succession.view") && user.role === "employee") {
      const myGoals = snapshot.goals.filter((g) => g.personId === me?.id);
      const myPlans = (snapshot.developmentPlans ?? []).filter((d) => d.personId === me?.id);
      return {
        text: [
          `Your Readiness & Career Summary:`,
          `• Personal goals tracked: ${myGoals.length} (${myGoals.filter((g) => g.readiness).length} readiness-linked).`,
          `• Development plans assigned: ${myPlans.length}.`,
          "Organisation-wide succession slates stay visible to leadership and HR.",
        ].join("\n"),
        links: [
          { label: "Readiness", href: "/app/readiness" },
          { label: "Career Path", href: "/app/career" },
        ],
        followUps: ["My KPI score", "My leave balances"],
      };
    }
    if (!roles.length) {
      return {
        text: "No critical positions have been configured yet. Create critical chairs in Succession or Positions to track single points of failure and get AutoPilot successor recommendations.",
        links: [
          { label: "Position & Strategic roles", href: "/app/positions" },
          { label: "Succession", href: "/app/succession" },
        ],
      };
    }
    const exposed = health.failures;
    const lines = [
      `Succession Coverage: ${health.coverage}% ready-now across ${health.critical} critical position${health.critical === 1 ? "" : "s"} (bench depth ${health.bench}, ${exposed.length} single point${exposed.length === 1 ? "" : "s"} of failure).`,
    ];
    if (exposed.length) {
      lines.push("Highest-priority gaps & AutoPilot candidate matches:");
      for (const role of exposed.slice(0, 4)) {
        const top = matchSuccessor(snapshot, role)[0];
        lines.push(
          `• ${role.title} (Risk ${role.impact * role.vacancy}/25): ${top ? `suggest ${fullName(top.person)} (${top.score}% fit — ${top.reasons[0] ?? "strong match"})` : "no internal candidate matched yet"}`,
        );
      }
    } else {
      lines.push("Every high-impact chair currently has a confirmed ready-now successor.");
    }
    lines.push("Governance: Naming or promoting a successor always requires human approval.");
    return {
      text: lines.join("\n"),
      links: [
        { label: "Open Succession", href: "/app/succession" },
        ...(can(user.role, "ai.review") ? [{ label: "AutoPilot Inbox", href: "/app/inbox" }] : []),
      ],
      followUps: ["Pending AutoPilot drafts", "Executive briefing"],
    };
  }

  // 7. Performance, KPIs, top performers, appraisals
  if (/kpi|score|performance|performer|review|grade|appraisal|attention|coach/.test(q)) {
    if (!kpis.length) {
      return {
        text: `No ${kpiWord} records have been logged yet in your current scope. Add goals and KPIs on the Performance page to unlock weighted scoring and AI review drafts.`,
        links: [{ label: "Open Performance", href: "/app/performance" }],
      };
    }
    const avg = weightedScore(kpis);
    const ranked = people
      .map((p) => {
        const pk = kpis.filter((k) => k.personId === p.id);
        return pk.length ? { person: p, score: weightedScore(pk), count: pk.length } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score);
    const reds = kpis.filter((k) => rag(k) === "red");

    if (/top|best|high/.test(q) && ranked.length) {
      return {
        text: [
          `Top Performers in Scope:`,
          ...ranked.slice(0, 5).map((r, i) => `${i + 1}. ${fullName(r.person)} (${r.person.title}) — ${formatScore(r.score)}/5 (${gradeFromScore(r.score)})`),
        ].join("\n"),
        links: [{ label: "Open Performance", href: "/app/performance" }],
        followUps: ["KPIs needing attention", "Executive briefing"],
      };
    }
    if (/attention|behind|red|low|coach|weak/.test(q)) {
      if (!reds.length) {
        return {
          text: `No red-flagged ${kpiWord}s right now! Overall weighted score is ${formatScore(avg)}/5 (${gradeFromScore(avg)}).`,
          links: [{ label: "Open Performance", href: "/app/performance" }],
        };
      }
      return {
        text: [
          `${reds.length} ${kpiWord}${reds.length === 1 ? "" : "s"} tracking behind target:`,
          ...reds.slice(0, 5).map((k) => {
            const owner = snapshot.people.find((p) => p.id === k.personId);
            return `• ${fullName(owner)} — ${k.name}: ${k.actual}/${k.target} ${k.unit}`;
          }),
        ].join("\n"),
        links: [{ label: "Review in Performance", href: "/app/performance" }],
        followUps: ["Top performers", "Pending AutoPilot drafts"],
      };
    }
    return {
      text: [
        `${kpiWord} Summary (${kpis.length} measures across ${ranked.length} staff):`,
        `• Weighted score: ${formatScore(avg)}/5.0 (${gradeFromScore(avg)}).`,
        `• Red alerts: ${reds.length} measure${reds.length === 1 ? "" : "s"} behind target.`,
        ...(ranked[0] ? [`• Leading performer: ${fullName(ranked[0].person)} at ${formatScore(ranked[0].score)}/5.`] : []),
        "AI prepares review drafts only — managers finalize every rating.",
      ].join("\n"),
      links: [{ label: "Open Performance", href: "/app/performance" }],
      followUps: ["Top performers", "KPIs needing attention"],
    };
  }

  // 8. Credentials & compliance
  if (/credential|compliance|expir|certif|missing/.test(q)) {
    const flagged = people.flatMap((p) => credentialGaps(p).map((c) => ({ p, c })));
    if (!flagged.length) {
      return {
        text: "All visible employee credentials are valid — no expired, missing, or expiring certifications flagged.",
        links: [{ label: "Employee Directory", href: "/app/people" }],
      };
    }
    return {
      text: [
        `${flagged.length} credential item${flagged.length === 1 ? "" : "s"} require attention:`,
        ...flagged.slice(0, 6).map(({ p, c }) => `• ${fullName(p)} — ${c.label}: ${c.status}${c.expiresOn ? ` (${c.expiresOn})` : ""}`),
      ].join("\n"),
      links: [
        { label: "Employee Directory", href: "/app/people" },
        ...(can(user.role, "ai.review") ? [{ label: "AutoPilot Inbox", href: "/app/inbox" }] : []),
      ],
      followUps: ["Pending AutoPilot drafts", "Executive briefing"],
    };
  }

  // 9. AutoPilot / AI capabilities & drafts
  if (/ai|autopilot|inbox|draft|scan|what can you/.test(q)) {
    const lines = [
      pendingAi.length
        ? `${pendingAi.length} AutoPilot draft${pendingAi.length === 1 ? "" : "s"} waiting for human review:`
        : "The AutoPilot inbox is currently clear. Run an AutoPilot Scan in the Inbox to analyze live leave cover, succession gaps, KPI trends, and credential renewals.",
      ...pendingAi.slice(0, 4).map((item) => `• [${item.confidence}%] ${item.title} — ${item.summary}`),
      "Governance rule: AutoPilot drafts recommendations with reasons and confidence scores. It can NEVER decline leave, discipline staff, or promote anyone without human approval.",
    ];
    return {
      text: lines.join("\n"),
      links: can(user.role, "ai.review") ? [{ label: "Open AutoPilot Inbox", href: "/app/inbox" }] : undefined,
      followUps: ["Single points of failure", "Who needs leave cover?", "Executive briefing"],
    };
  }

  // 10. Hierarchy, units, headcount, recent hires
  if (/recent|joined|new hire|newest/.test(q)) {
    const recent = [...people].sort((a, b) => b.hiredOn.localeCompare(a.hiredOn) || b.id.localeCompare(a.id)).slice(0, 5);
    if (!recent.length) {
      return {
        text: "No employees are on record yet. Import a roster or wait for employees to join your organisation.",
        links: [{ label: "Employee Directory", href: "/app/people" }],
      };
    }
    return {
      text: [
        `Most recently joined employees:`,
        ...recent.map((p) => `• ${fullName(p)} — ${p.title} (${p.email}, joined ${p.hiredOn})`),
      ].join("\n"),
      links: [{ label: "Employee Directory", href: "/app/people" }],
    };
  }

  if (/region|branch|headquarter|statistic|how many|headcount|director|supervisor|tree|unit|department/.test(q)) {
    const pulses = visiblePulses(snapshot, user);
    return {
      text: pulses.length ? answerAboutTree(snapshot, user, question) : `Currently ${people.length} active employee${people.length === 1 ? "" : "s"} across ${snapshot.units.filter((u) => !u.archived).length} active unit${snapshot.units.filter((u) => !u.archived).length === 1 ? "" : "s"}.`,
      links: [{ label: "Organisation Structure", href: "/app/org" }],
      followUps: ["Who is in my scope?", "Executive briefing"],
    };
  }

  if (/who|people|team|staff|directory/.test(q)) {
    if (!people.length) {
      return {
        text: "No employees are in your directory yet. You can add staff manually, import a CSV/Excel file, or let employees select your company when creating their personal account.",
        links: [{ label: "Employee Directory", href: "/app/people" }],
      };
    }
    const list = people.slice(0, 6).map((p) => `• ${fullName(p)} — ${p.title}`);
    return {
      text: [
        `People in your scope (${people.length} total):`,
        ...list,
        ...(people.length > 6 ? [`…and ${people.length - 6} more. Ask me about any person by name for full details.`] : ["Tip: Ask me about any person by name for their KPIs, unit, and credentials."]),
      ].join("\n"),
      links: [{ label: "Employee Directory", href: "/app/people" }],
    };
  }

  // 11. Security, 2FA, audit, portal link
  if (/audit|security|2fa|mfa|log/.test(q)) {
    const recentAudit = [...snapshot.audit].slice(-4).reverse();
    return {
      text: [
        `Workspace Security & Audit:`,
        `• Your 2FA status: ${account?.mfaEnabled ? "Enabled (Authenticator active)" : "Off (recommended to enable in Settings)"}.`,
        `• Audit log entries: ${snapshot.audit.length} hash-chained record${snapshot.audit.length === 1 ? "" : "s"}.`,
        ...(recentAudit.length ? ["• Latest activity:", ...recentAudit.map((e) => `  – ${e.action} by ${e.actor} (${e.entity})`)] : []),
      ].join("\n"),
      links: [
        { label: "Security & 2FA", href: "/app/settings?tab=security" },
        ...(can(user.role, "audit.view") ? [{ label: "Audit Trail", href: "/app/audit" }] : []),
      ],
    };
  }

  if (/link|url|portal|sign in|login/.test(q)) {
    return {
      topic: "security",
      text: portal
        ? `Your unique personal sign-in link is \`${portal}\`. It is bound exclusively to **${user.displayName}** (nobody else can sign in using your link, and password/2FA are still required).`
        : "Your unique personal portal link will appear once a portal code is assigned to your account.",
      links: [{ label: "Account Settings", href: "/app/settings" }],
    };
  }

  return {
    topic: "general",
    text: [
      `Hey ${first} — I'm right here for **${orgName}** (${pageLabel(pathname, false)}). Feel free to chat naturally or ask me anything about your dashboard!`,
      ``,
      `Here are a few things I can help with right now:`,
      `• **Daily priorities & executive briefing** — what needs attention first`,
      `• **Team lookup** — ask about anyone in your scope by name`,
      `• **Succession & Random Selector** — single points of failure & top candidates`,
      `• **${leaveWord} & ${kpiWord}s** — balances, reliever cover, top performers & coaching`,
      `• **Setup & security** — importing employees, SMTP email guides, 2FA & your portal link`,
    ].join("\n"),
    followUps: ["What should I focus on today?", ...getContextualPrompts(user, pathname).slice(0, 3)],
  };
}
