import { answerAboutTree, rolesInScope, visiblePulses } from "./cascade";
import { closingBalance, suggestCoverage } from "./leave-engine";
import { formatScore, gradeFromScore, rag, weightedScore } from "./performance-engine";
import { can } from "./permissions";
import { fullName, peopleInScope, TODAY } from "./scope";
import { credentialGaps, isSinglePoint, matchSuccessor, successionHealth } from "./succession-engine";
import { PLATFORM_LABEL } from "./suite";
import type { AiItem, PlatformAccount, SessionUser, Snapshot } from "./types";

export type AiLink = {
  label: string;
  href: string;
};

export type AiReply = {
  text: string;
  links?: AiLink[];
  followUps?: string[];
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
  if (pathname.includes("/positions")) return "Critical Positions";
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
    const soon = addDays(TODAY, 60);
    const lapsed = orgs.filter((o) => o.renewsOn && o.renewsOn < TODAY);
    const dueSoon = orgs.filter((o) => o.renewsOn && o.renewsOn >= TODAY && o.renewsOn <= soon);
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
  if (session.role === "super_admin") return [];
  const people = peopleInScope(snapshot, session).filter((p) => p.status !== "separated");
  const roles = rolesInScope(snapshot, session);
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

  // 2. Succession bench recommendations for critical chairs without ready-now cover
  const exposedRoles = roles
    .filter((role) => isSinglePoint(role) || (role.impact >= 3 && role.successors.length === 0))
    .sort((a, b) => b.impact * b.vacancy - a.impact * a.vacancy);
  for (const role of exposedRoles.slice(0, 4)) {
    const candidates = matchSuccessor(snapshot, role).filter(
      (c) => !role.successors.some((s) => s.personId === c.person.id),
    );
    const best = candidates[0];
    if (!best) continue;
    const dedupe = `successor:${role.id}:${best.person.id}`;
    if (existingKeys.has(dedupe)) continue;
    existingKeys.add(dedupe);
    created.push({
      id: `ai-suc-${stamp}-${created.length + 1}`,
      kind: "successor",
      title: `Bench candidate for ${role.title}`,
      summary: `Nominate ${fullName(best.person)} (${best.person.title}) onto the ${role.title} succession slate (${best.score}% fit).`,
      reasoning: best.reasons.length ? best.reasons : ["Strong internal alignment with unit and role requirements."],
      confidence: best.score,
      sources: ["Critical positions", "9-Box", "Hierarchy", "Credentials"],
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

function answerPlatformQuery(snapshot: Snapshot, user: SessionUser, question: string, pathname: string): AiReply {
  const q = question.toLowerCase().trim();
  const orgs: PlatformAccount[] = snapshot.platformOrgs ?? [];
  const tickets = snapshot.tickets ?? [];
  const openTickets = tickets.filter((t) => t.status !== "closed");
  const account = snapshot.users.find((u) => u.id === user.id);
  const duty = PLATFORM_LABEL[account?.platformRole ?? "super_admin"];
  const soon = addDays(TODAY, 60);
  const lapsed = orgs.filter((o) => o.renewsOn && o.renewsOn < TODAY);
  const dueSoon = orgs.filter((o) => o.renewsOn && o.renewsOn >= TODAY && o.renewsOn <= soon);
  const totalSeats = orgs.reduce((sum, o) => sum + o.seats, 0);
  const usedSeats = orgs.reduce((sum, o) => sum + o.usedSeats, 0);
  const seatPct = totalSeats ? Math.round((usedSeats / totalSeats) * 100) : 0;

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
    const trial = orgs.filter((o) => o.plan === "trial").length;
    const growth = orgs.filter((o) => o.plan === "growth").length;
    const enterprise = orgs.filter((o) => o.plan === "enterprise").length;
    const lines = [
      `Subscription & Seat Summary:`,
      `• Seats: ${usedSeats.toLocaleString()} / ${totalSeats.toLocaleString()} (${seatPct}% utilised).`,
      `• Plans: ${enterprise} Enterprise, ${growth} Growth, ${trial} Trial.`,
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

  if (/config|session|retention|maintenance|policy/.test(q)) {
    return {
      text: [
        `Platform Configuration:`,
        `• Session timeout: ${snapshot.platformConfig.sessionMinutes} minutes.`,
        `• Audit & data retention: ${snapshot.platformConfig.retentionYears} years.`,
        `• Export boundary: ${snapshot.platformConfig.exportRole}`,
        `• Maintenance notice: ${snapshot.platformConfig.maintenanceNote || "None posted (System Online)."}`,
      ].join("\n"),
      links: [{ label: "Open Configuration", href: "/app/platform/configuration" }],
      followUps: ["2FA adoption", "Executive briefing"],
    };
  }

  return {
    text: `You are signed into the Aegis Control Plane as ${duty} (${pageLabel(pathname, true)}). Ask me for an executive briefing, specific organisation details, renewal risks, seat utilisation, open support tickets, security/2FA posture, or audit logs. Employee records remain strictly isolated inside each organisation.`,
    links: [
      { label: "Platform Reports", href: "/app/platform/reports" },
      { label: "Organisations", href: "/app/platform/organisations" },
    ],
    followUps: ["Executive briefing", "Renewals due soon", "Open support cases", "Security & failed logins"],
  };
}

/**
 * Context-aware AI Assistant engine for both Platform Admin and Workspace dashboards.
 */
export function answerAssistantQuery(
  snapshot: Snapshot,
  user: SessionUser,
  question: string,
  pathname = "/app",
  terms?: { kpi?: string; leave?: string; successor?: string; employees?: string },
): AiReply {
  if (user.role === "super_admin") {
    return answerPlatformQuery(snapshot, user, question, pathname);
  }

  const q = question.toLowerCase().trim();
  const kpiWord = terms?.kpi ?? "KPI";
  const leaveWord = terms?.leave ?? "Leave";
  const people = peopleInScope(snapshot, user).filter((p) => p.status !== "separated");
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
    const gaps = credentialGaps(mentionedPerson);
    const pLeave = snapshot.requests.filter((r) => r.personId === mentionedPerson.id && OPEN_LEAVE_STATUSES.has(r.status));
    const reports = people.filter((p) => p.supervisorId === mentionedPerson.id);
    return {
      text: [
        `${fullName(mentionedPerson)} — ${mentionedPerson.title} (${mentionedPerson.staffId})`,
        `• Unit: ${unit?.name ?? orgName} · Status: ${mentionedPerson.status} · Hired: ${mentionedPerson.hiredOn}`,
        `• Email: ${mentionedPerson.email}${mentionedPerson.phone ? ` · Phone: ${mentionedPerson.phone}` : ""}`,
        `• Reports to: ${supervisor ? fullName(supervisor) : "Unassigned"} · Direct reports: ${reports.length}`,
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
        asOf: TODAY,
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
          { label: "Critical Positions", href: "/app/positions" },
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
      text: portal
        ? `Your verified personal sign-in link is ${portal}. It opens the sign-in screen pre-configured for ${user.displayName} (password and 2FA still required).`
        : "Your personal portal link will appear once a portal code is assigned to your account.",
      links: [{ label: "Account Settings", href: "/app/settings" }],
    };
  }

  return {
    text: [
      `I am Aegis AI for ${orgName} (currently on ${pageLabel(pathname, false)}).`,
      `I can analyze live workspace data for you — ask about:`,
      `• Executive briefing & health summary`,
      `• Any employee by name (KPIs, unit, credentials, leave)`,
      `• Succession gaps, single points of failure & top successor matches`,
      `• ${leaveWord} balances, open queues & cover suggestions`,
      `• ${kpiWord} scores, top performers & coaching priorities`,
      `• AutoPilot drafts, compliance alerts & security status`,
    ].join("\n"),
    followUps: getContextualPrompts(user, pathname),
  };
}
