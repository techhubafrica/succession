"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  GraduationCap,
  Headphones,
  ListChecks,
  MapPin,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import { ShieldMark } from "@/components/marketing/chrome";
import { useWorkspace } from "@/components/workspace/state";
import { closingBalance } from "@/lib/leave-engine";
import { rolesInScope } from "@/lib/cascade";
import { ROLE_DISPLAY } from "@/lib/portal";
import { peopleInScope, resolvePlacement, todayIso } from "@/lib/scope";
import { successionHealth } from "@/lib/succession-engine";
import { PLATFORM_LABEL } from "@/lib/suite";

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

export function WelcomeScreen() {
  const router = useRouter();
  const { data, user, orgName, orgLogo, pack, mode, setMode } = useWorkspace();
  const [greeting, setGreeting] = useState("Good Morning");
  const [typedCount, setTypedCount] = useState(0);
  const [entering, setEntering] = useState(false);
  const [nextTarget, setNextTarget] = useState<string>("");

  const isPlatform = user.role === "super_admin";
  const isEmployee = user.role === "employee";
  const account = data.users.find((u) => u.id === user.id);
  const asOfToday = todayIso();
  const currentYear = Number(asOfToday.slice(0, 4));
  const planningPeriod = data.tenant.settings?.planningPeriod || `FY${currentYear}`;

  useEffect(() => {
    setGreeting(timeGreeting());
    const params = new URLSearchParams(window.location.search);
    const rawNext = params.get("next") || "";
    if (isPlatform && rawNext.startsWith("/app/platform") && rawNext !== "/app/platform/welcome") {
      setNextTarget(rawNext);
    } else if (!isPlatform && rawNext.startsWith("/app") && !rawNext.startsWith("/app/platform") && rawNext !== "/app/welcome") {
      setNextTarget(rawNext);
    }
  }, [isPlatform]);

  const me = useMemo(
    () => data.people.find((p) => p.id === user.personId),
    [data.people, user.personId],
  );
  const myPlacement = useMemo(
    () => (isPlatform ? null : resolvePlacement(data, me, pack)),
    [data, isPlatform, me, pack],
  );

  // Live system metrics connected directly to the PostgreSQL workspace snapshot
  const liveContext = useMemo(() => {
    if (isPlatform) {
      const orgCount = data.platformOrgs?.length ?? 0;
      const activeAccounts = data.users.filter((u) => !u.blocked).length;
      const openTickets = (data.tickets ?? []).filter((t) => t.status !== "closed").length;
      const message = `Welcome to TechHubAfrica Platform Control. ${orgCount} registered organisation${orgCount === 1 ? "" : "s"}, ${activeAccounts} active account${activeAccounts === 1 ? "" : "s"}, and ${openTickets} open support conversation${openTickets === 1 ? "" : "s"} are live and synchronized for your review.`;
      return {
        roleLabel: account?.platformRole ? PLATFORM_LABEL[account.platformRole] : "Platform Administrator",
        headline: `${greeting}, ${user.displayName}`,
        message,
        cards: [
          { label: "Organisations", value: String(orgCount), note: "Connected Workspaces", icon: Building2, accent: "#0E7A40" },
          { label: "Active Accounts", value: String(activeAccounts), note: "Verified Platform Users", icon: Users, accent: "#D76909" },
          { label: "Support Desk", value: String(openTickets), note: openTickets > 0 ? "Open Conversations" : "All Caught Up", icon: Headphones, accent: "#11924D" },
        ],
      };
    }

    if (isEmployee) {
      const openTasks = (data.tasks ?? []).filter(
        (t) => user.personId && t.assigneePersonId === user.personId && t.status !== "completed",
      ).length;
      const firstType = data.leaveTypes[0];
      let leaveDays = 0;
      if (me && firstType) {
        const bal = data.balances.find(
          (b) => b.personId === me.id && b.typeKey === firstType.key && b.year === currentYear,
        );
        leaveDays = closingBalance({
          type: firstType,
          hiredOn: me.hiredOn,
          year: currentYear,
          asOf: asOfToday,
          opening: bal?.opening ?? 0,
          carried: bal?.carried ?? 0,
          used: bal?.used ?? 0,
          encashed: bal?.encashed ?? 0,
        });
      }
      const myDev = (data.developmentPlans ?? []).filter((d) => user.personId && d.personId === user.personId).length;
      const myCourses = (data.courses ?? []).filter(
        (c) => user.personId && c.enrolments.some((e) => e.personId === user.personId),
      ).length;
      const unreadNotices = (data.notices ?? []).filter((n) => n.userId === user.id && !n.read).length;
      const growthTotal = myDev + myCourses;
      const message = `Welcome back to ${orgName}. Your personal workspace for ${planningPeriod} is live and ready. You have ${openTasks} open task${openTasks === 1 ? "" : "s"}, ${leaveDays} available leave day${leaveDays === 1 ? "" : "s"}, and ${growthTotal} active development & learning item${growthTotal === 1 ? "" : "s"}${unreadNotices > 0 ? ` (${unreadNotices} unread notification${unreadNotices === 1 ? "" : "s"})` : ""}.`;
      return {
        roleLabel: ROLE_DISPLAY[user.role] ?? "Employee",
        headline: `${greeting}, ${user.displayName}`,
        message,
        cards: [
          { label: "Open Tasks", value: String(openTasks), note: openTasks > 0 ? "Assigned To You" : "All Completed", icon: ListChecks, accent: "#0E7A40" },
          { label: firstType?.name ? `${firstType.name} Balance` : "Leave Balance", value: `${leaveDays}d`, note: `Cycle ${currentYear}`, icon: CalendarDays, accent: "#D76909" },
          { label: "Growth & Learning", value: String(growthTotal), note: `${myDev} Plans · ${myCourses} Courses`, icon: GraduationCap, accent: "#11924D" },
        ],
      };
    }

    const activePeople = peopleInScope(data, user).filter((p) => p.status !== "separated");
    const scopedRoles = rolesInScope(data, user);
    const health = successionHealth(scopedRoles);
    const pendingLeaves = data.requests.filter(
      (r) =>
        activePeople.some((p) => p.id === r.personId) &&
        ["submitted", "in_review"].includes(r.status),
    ).length;
    const pendingAi = data.ai.filter((a) => a.status === "pending").length;
    const pendingPromotions = data.promotions.filter(
      (p) => p.status === "pending" && activePeople.some((person) => person.id === p.personId),
    ).length;
    const unreadNotices = (data.notices ?? []).filter((n) => n.userId === user.id && !n.read).length;
    const attentionTotal = pendingLeaves + pendingAi + pendingPromotions;

    const message = `Welcome back to ${orgName}. Your ${planningPeriod} Workforce Development & Continuity workspace is synced and ready. ${activePeople.length} active employee${activePeople.length === 1 ? "" : "s"} are in scope, succession coverage stands at ${health.coverage}%, and ${attentionTotal > 0 ? `${attentionTotal} pending item${attentionTotal === 1 ? "" : "s"} await your review today` : "your approval queues are clear"}.`;

    return {
      roleLabel: ROLE_DISPLAY[user.role] ?? "Administrator",
      headline: `${greeting}, ${user.displayName}`,
      message,
      cards: [
        { label: "Active Employees", value: activePeople.length.toLocaleString(), note: "In Your Scope", icon: Users, accent: "#0E7A40" },
        { label: "Succession Coverage", value: `${health.coverage}%`, note: `${scopedRoles.length} Strategic Roles`, icon: ShieldCheck, accent: "#D76909" },
        {
          label: "Items To Review",
          value: String(attentionTotal || unreadNotices),
          note: attentionTotal > 0 ? "Approvals & Drafts" : unreadNotices > 0 ? "Unread Notifications" : "Queue Clear",
          icon: Sparkles,
          accent: "#11924D",
        },
      ],
    };
  }, [account?.platformRole, asOfToday, currentYear, data, greeting, isEmployee, isPlatform, me, orgName, planningPeriod, user]);

  // Automated typewriter animation (respects prefers-reduced-motion)
  useEffect(() => {
    const full = liveContext.message;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setTypedCount(full.length);
      return;
    }
    setTypedCount(0);
    const id = window.setInterval(() => {
      setTypedCount((prev) => {
        if (prev >= full.length) {
          window.clearInterval(id);
          return full.length;
        }
        return prev + 2;
      });
    }, 24);
    return () => window.clearInterval(id);
  }, [liveContext.message]);

  const dashboardHref = nextTarget || (isPlatform ? "/app/platform" : "/app");

  function handleStartWork() {
    if (entering) return;
    setEntering(true);
    router.push(dashboardHref);
  }

  const typedMessage = liveContext.message.slice(0, typedCount);
  const doneTyping = typedCount >= liveContext.message.length;

  return (
    <div
      className="relative flex min-h-screen flex-col justify-between overflow-hidden px-4 py-6 sm:px-8 sm:py-8"
      style={{
        background:
          mode === "dark"
            ? "radial-gradient(900px 480px at 10% 0%, rgba(14,122,64,0.34), transparent 60%), radial-gradient(760px 460px at 95% 100%, rgba(215,105,9,0.24), transparent 58%), #07140E"
            : "radial-gradient(900px 480px at 8% -5%, rgba(14,122,64,0.14), transparent 60%), radial-gradient(760px 460px at 96% 105%, rgba(215,105,9,0.14), transparent 58%), #F7FAF8",
      }}
    >
      {/* Top TechHub Africa Brand Bar */}
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {isPlatform ? (
            <ShieldMark className="h-10 w-10 shrink-0 rounded-xl shadow-md" />
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={orgLogo || "/brand/techhubafrica-icon.jpg?v=4"}
              alt={orgName}
              className="h-10 w-10 shrink-0 rounded-xl border border-[#0E7A40]/20 bg-white object-contain p-1 shadow-sm"
            />
          )}
          <div className="leading-tight">
            <p className="display text-base font-extrabold text-[var(--ink)] sm:text-lg">
              Workforce Development &amp; Continuity
            </p>
            <p className="text-xs font-semibold text-[#0E7A40] dark:text-[#4ADE80]">
              {isPlatform ? "TechHubAfrica · Control Plane" : orgName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-[#0E7A40]/25 bg-[#0E7A40]/10 px-3 py-1 text-xs font-semibold text-[#0E7A40] dark:text-[#4ADE80] sm:inline-flex">
            <span className="live-dot" /> System Connected
          </span>
          <button
            type="button"
            className="icon-btn grid"
            aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => void setMode(mode === "dark" ? "light" : "dark")}
          >
            {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main Welcome Arrival Card */}
      <main className="mx-auto my-8 w-full max-w-4xl">
        <motion.section
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-xl"
        >
          {/* TechHub Africa Green Hero Ribbon with Orange Accent */}
          <div
            className="relative px-6 py-7 text-white sm:px-10 sm:py-9"
            style={{
              background:
                "radial-gradient(520px 260px at 96% 12%, rgba(234,145,33,0.42), transparent 62%), linear-gradient(135deg, #094F2A 0%, #0E7A40 58%, #11924D 100%)",
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-1 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-white">
                <CheckCircle2 size={13} className="text-[#FDE68A]" /> {liveContext.roleLabel}
              </span>
              {!isPlatform && myPlacement && myPlacement.levels.slice(-1).map((lvl) => (
                <span
                  key={lvl.name}
                  className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90"
                >
                  <MapPin size={12} /> {lvl.name}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 rounded-full border border-[#EA9121]/50 bg-[#D76909]/85 px-3 py-1 text-xs font-bold text-white">
                {planningPeriod}
              </span>
            </div>

            <h1 className="display mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {liveContext.headline}
            </h1>
            <div className="mt-3 h-1 w-20 rounded-full bg-gradient-to-r from-[#EA9121] to-[#FBBF24]" />
          </div>

          {/* Live Automated Welcome Narrative + System Metrics + Start Work Button */}
          <div className="space-y-6 px-6 py-7 sm:px-10 sm:py-8">
            <div className="min-h-[4.75rem] rounded-2xl border border-[#0E7A40]/18 bg-[#0E7A40]/[0.04] p-4 sm:p-5 dark:bg-[#0E7A40]/12">
              <p className="text-base leading-relaxed font-medium text-[var(--ink)] sm:text-lg">
                {typedMessage}
                {!doneTyping && (
                  <span
                    className="ml-0.5 inline-block h-5 w-0.5 animate-pulse align-middle bg-[#D76909]"
                    aria-hidden
                  />
                )}
              </p>
            </div>

            {/* 3 Live Connected Metrics */}
            <div className="grid gap-3 sm:grid-cols-3">
              {liveContext.cards.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.label}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.16 + idx * 0.08, duration: 0.35 }}
                    className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/60 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                        {card.label}
                      </span>
                      <span
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl"
                        style={{ background: `${card.accent}18`, color: card.accent }}
                      >
                        <Icon size={16} />
                      </span>
                    </div>
                    <p className="display mt-2 text-2xl font-extrabold text-[var(--ink)]">
                      {card.value}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[var(--muted)]">{card.note}</p>
                  </motion.div>
                );
              })}
            </div>

            {/* Start Work Primary Action */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--line)] pt-5">
              <p className="text-xs font-medium text-[var(--muted)]">
                Everything is up to date. Click below to open your dashboard.
              </p>
              <button
                type="button"
                onClick={handleStartWork}
                disabled={entering}
                className="inline-flex items-center justify-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl disabled:opacity-60 sm:text-base"
                style={{
                  background: "linear-gradient(135deg, #D76909 0%, #EA9121 100%)",
                  boxShadow: "0 12px 28px rgba(215, 105, 9, 0.34)",
                }}
              >
                <span>{entering ? "Opening Dashboard…" : "Start Work"}</span>
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        </motion.section>
      </main>

      {/* Footer */}
      <footer className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <span>Workforce Development &amp; Continuity · Powered by TechHubAfrica</span>
        <span>{asOfToday}</span>
      </footer>
    </div>
  );
}
