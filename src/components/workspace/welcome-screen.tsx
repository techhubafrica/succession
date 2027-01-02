"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Compass,
  GitBranch,
  GraduationCap,
  Headphones,
  ListChecks,
  MapPin,
  Moon,
  Route,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Users,
  Zap,
} from "lucide-react";
import { ShieldMark } from "@/components/marketing/chrome";
import { resolveAutoPlanningPeriod } from "@/lib/fiscal-year";
import { useWorkspace } from "@/components/workspace/state";
import { closingBalance } from "@/lib/leave-engine";
import { rolesInScope } from "@/lib/cascade";
import { ROLE_DISPLAY } from "@/lib/portal";
import { peopleInScope, resolvePlacement, todayIso } from "@/lib/scope";
import { successionHealth } from "@/lib/succession-engine";
import { PLATFORM_LABEL } from "@/lib/suite";

function getTimeMeta() {
  const h = new Date().getHours();
  if (h < 12) return { greeting: "Good Morning", period: "morning" as const };
  if (h < 17) return { greeting: "Good Afternoon", period: "afternoon" as const };
  return { greeting: "Good Evening", period: "evening" as const };
}

function AnimatedNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const target = Math.max(0, Math.round(value));
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(target);
      return;
    }
    const start = performance.now();
    const duration = 900;
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <>
      {display.toLocaleString()}
      {suffix}
    </>
  );
}

const AMBIENT_SPARKS = [
  { id: 1, left: "8%", top: "22%", size: 6, delay: 0, dur: 7.5, color: "#0E7A40" },
  { id: 2, left: "18%", top: "74%", size: 8, delay: 1.2, dur: 9.2, color: "#EA9121" },
  { id: 3, left: "34%", top: "14%", size: 5, delay: 0.6, dur: 8.1, color: "#22C55E" },
  { id: 4, left: "64%", top: "18%", size: 7, delay: 1.8, dur: 8.8, color: "#D76909" },
  { id: 5, left: "82%", top: "30%", size: 6, delay: 0.4, dur: 7.9, color: "#11924D" },
  { id: 6, left: "90%", top: "72%", size: 9, delay: 1.5, dur: 9.6, color: "#EA9121" },
  { id: 7, left: "48%", top: "86%", size: 5, delay: 2.1, dur: 8.4, color: "#0E7A40" },
  { id: 8, left: "74%", top: "84%", size: 6, delay: 0.9, dur: 7.3, color: "#22C55E" },
];

export function WelcomeScreen() {
  const router = useRouter();
  const { data, user, orgName, orgLogo, pack, mode, setMode } = useWorkspace();
  const containerRef = useRef<HTMLDivElement>(null);

  const [timeMeta, setTimeMeta] = useState<{ greeting: string; period: "morning" | "afternoon" | "evening" }>({
    greeting: "Good Morning",
    period: "morning",
  });
  const [clockText, setClockText] = useState("");
  const [dateText, setDateText] = useState("");
  const [typedCount, setTypedCount] = useState(0);
  const [tickerIdx, setTickerIdx] = useState(0);
  const [syncPct, setSyncPct] = useState(0);
  const [entering, setEntering] = useState(false);
  const [nextTarget, setNextTarget] = useState<string>("");
  const [pointer, setPointer] = useState({ x: 50, y: 35 });

  const isPlatform = user.role === "super_admin";
  const isEmployee = user.role === "employee";
  const account = data.users.find((u) => u.id === user.id);
  const asOfToday = todayIso();
  const currentYear = Number(asOfToday.slice(0, 4));
  const planningPeriod = resolveAutoPlanningPeriod(data.tenant.settings?.planningPeriod);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setTimeMeta(getTimeMeta());
      setClockText(
        now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
      setDateText(
        now.toLocaleDateString([], {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        }),
      );
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawNext = params.get("next") || "";
    if (isPlatform && rawNext.startsWith("/app/platform") && rawNext !== "/app/platform/welcome") {
      setNextTarget(rawNext);
    } else if (!isPlatform && rawNext.startsWith("/app") && !rawNext.startsWith("/app/platform") && rawNext !== "/app/welcome") {
      setNextTarget(rawNext);
    }
  }, [isPlatform]);

  // Smooth workspace sync progress sweep 0 -> 100
  useEffect(() => {
    const t1 = window.setTimeout(() => setSyncPct(64), 120);
    const t2 = window.setTimeout(() => setSyncPct(100), 520);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  const me = useMemo(
    () => data.people.find((p) => p.id === user.personId),
    [data.people, user.personId],
  );
  const myPlacement = useMemo(
    () => (isPlatform ? null : resolvePlacement(data, me, pack)),
    [data, isPlatform, me, pack],
  );

  // Live system metrics connected directly to PostgreSQL snapshot
  const liveContext = useMemo(() => {
    if (isPlatform) {
      const orgCount = data.platformOrgs?.length ?? 0;
      const activeAccounts = data.users.filter((u) => !u.blocked).length;
      const openTickets = (data.tickets ?? []).filter((t) => t.status !== "closed").length;
      const activeOrgs = (data.platformOrgs ?? []).filter((o) => o.status === "active").length;
      const healthPct = orgCount > 0 ? Math.round((activeOrgs / orgCount) * 100) : 100;

      return {
        roleLabel: account?.platformRole ? PLATFORM_LABEL[account.platformRole] : "Platform Administrator",
        ringValue: healthPct,
        ringLabel: "Platform Active",
        ringSub: `${activeOrgs} of ${orgCount} Organisations Live`,
        message: `Welcome back to TechHubAfrica Platform Control. ${orgCount} registered organisation${orgCount === 1 ? "" : "s"}, ${activeAccounts} active account${activeAccounts === 1 ? "" : "s"}, and ${openTickets} open support conversation${openTickets === 1 ? "" : "s"} are live and synchronized for your command.`,
        highlights: [
          `Control Plane live with ${orgCount} connected organisation${orgCount === 1 ? "" : "s"} across PostgreSQL`,
          `${activeAccounts} verified platform & tenant account${activeAccounts === 1 ? "" : "s"} currently active`,
          openTickets > 0
            ? `${openTickets} support desk conversation${openTickets === 1 ? "" : "s"} awaiting attention`
            : "Support desk queue is completely clear",
        ],
        cards: [
          { label: "Organisations", num: orgCount, suffix: "", note: "Connected Workspaces", pct: Math.min(100, Math.max(20, orgCount * 15)), icon: Building2, tone: "green" as const },
          { label: "Active Accounts", num: activeAccounts, suffix: "", note: "Verified System Users", pct: Math.min(100, Math.max(25, activeAccounts * 3)), icon: Users, tone: "orange" as const },
          { label: "Support Desk", num: openTickets, suffix: "", note: openTickets > 0 ? "Open Conversations" : "All Caught Up", pct: openTickets > 0 ? Math.min(100, openTickets * 20) : 100, icon: Headphones, tone: "green" as const },
        ],
        quickLinks: [
          { href: "/app/platform/organisations", label: "Organisations", icon: Building2 },
          { href: "/app/platform/accounts", label: "Accounts", icon: Users },
          { href: "/app/platform/support", label: "Support Desk", icon: Headphones },
        ],
      };
    }

    if (isEmployee) {
      const myTasks = (data.tasks ?? []).filter((t) => user.personId && t.assigneePersonId === user.personId);
      const openTasks = myTasks.filter((t) => t.status !== "completed").length;
      const doneTasks = myTasks.filter((t) => t.status === "completed").length;
      const taskCompletionPct = myTasks.length > 0 ? Math.round((doneTasks / myTasks.length) * 100) : 100;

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
      const myDev = (data.developmentPlans ?? []).filter((d) => user.personId && d.personId === user.personId);
      const myCourses = (data.courses ?? []).filter(
        (c) => user.personId && c.enrolments.some((e) => e.personId === user.personId),
      );
      const unreadNotices = (data.notices ?? []).filter((n) => n.userId === user.id && !n.read).length;
      const growthTotal = myDev.length + myCourses.length;
      const devAvg = myDev.length
        ? Math.round(myDev.reduce((s, p) => s + (p.status === "completed" ? 100 : (p.progress ?? 0)), 0) / myDev.length)
        : taskCompletionPct;

      return {
        roleLabel: ROLE_DISPLAY[user.role] ?? "Employee",
        ringValue: devAvg,
        ringLabel: "Growth Momentum",
        ringSub: `${doneTasks}/${myTasks.length || 0} Tasks Completed`,
        message: `Welcome back to ${orgName}. Your personal workspace for ${planningPeriod} is synced and ready. You have ${openTasks} open task${openTasks === 1 ? "" : "s"}, ${leaveDays} available leave day${leaveDays === 1 ? "" : "s"}, and ${growthTotal} active development & learning item${growthTotal === 1 ? "" : "s"} driving your career progression.`,
        highlights: [
          openTasks > 0
            ? `${openTasks} active task${openTasks === 1 ? "" : "s"} ready for your progress update today`
            : "All your assigned tasks are currently completed",
          `${leaveDays} ${firstType?.name || "Leave"} day${leaveDays === 1 ? "" : "s"} available for ${currentYear}`,
          unreadNotices > 0
            ? `${unreadNotices} new notification${unreadNotices === 1 ? "" : "s"} waiting in your inbox`
            : `${growthTotal} development & training track${growthTotal === 1 ? "" : "s"} active on your profile`,
        ],
        cards: [
          { label: "Open Tasks", num: openTasks, suffix: "", note: openTasks > 0 ? "Assigned To You" : "All Completed", pct: taskCompletionPct, icon: ListChecks, tone: "green" as const },
          { label: firstType?.name ? `${firstType.name} Balance` : "Leave Balance", num: leaveDays, suffix: "d", note: `Cycle ${currentYear}`, pct: Math.min(100, Math.max(18, leaveDays * 4)), icon: CalendarDays, tone: "orange" as const },
          { label: "Growth & Learning", num: growthTotal, suffix: "", note: `${myDev.length} Plans · ${myCourses.length} Courses`, pct: devAvg, icon: GraduationCap, tone: "green" as const },
        ],
        quickLinks: [
          { href: "/app/tasks", label: "My Tasks", icon: ListChecks },
          { href: "/app/leave", label: "Leave Desk", icon: CalendarDays },
          { href: "/app/career", label: "Career Progression", icon: Route },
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
    const scopedTasksDone = (data.tasks ?? []).filter(
      (t) => t.status === "completed" && activePeople.some((p) => p.id === t.assigneePersonId),
    ).length;

    return {
      roleLabel: ROLE_DISPLAY[user.role] ?? "Administrator",
      ringValue: health.coverage,
      ringLabel: "Succession Ready",
      ringSub: `${scopedRoles.length} Strategic Role${scopedRoles.length === 1 ? "" : "s"} Tracked`,
      message: `Welcome back to ${orgName}. Your ${planningPeriod} Workforce Development & Continuity workspace is synchronized and live. ${activePeople.length} active employee${activePeople.length === 1 ? "" : "s"} are in scope, succession coverage stands at ${health.coverage}%, and ${attentionTotal > 0 ? `${attentionTotal} item${attentionTotal === 1 ? "" : "s"} await your decision today` : "all approval queues are clear"}.`,
      highlights: [
        `Succession Coverage at ${health.coverage}% across ${scopedRoles.length} strategic role${scopedRoles.length === 1 ? "" : "s"}`,
        `${activePeople.length} active employee${activePeople.length === 1 ? "" : "s"} synced · ${scopedTasksDone} completed team task${scopedTasksDone === 1 ? "" : "s"} recorded`,
        attentionTotal > 0
          ? `${attentionTotal} pending approval${attentionTotal === 1 ? "" : "s"} & AutoPilot draft${attentionTotal === 1 ? "" : "s"} ready for review`
          : unreadNotices > 0
            ? `${unreadNotices} unread workspace notification${unreadNotices === 1 ? "" : "s"}`
            : "All workforce governance & approval queues are up to date",
      ],
      cards: [
        { label: "Active Employees", num: activePeople.length, suffix: "", note: "In Your Scope", pct: Math.min(100, Math.max(25, activePeople.length * 3)), icon: Users, tone: "green" as const },
        { label: "Succession Coverage", num: health.coverage, suffix: "%", note: `${scopedRoles.length} Strategic Roles`, pct: health.coverage, icon: ShieldCheck, tone: "orange" as const },
        {
          label: "Items To Review",
          num: attentionTotal || unreadNotices,
          suffix: "",
          note: attentionTotal > 0 ? "Approvals & Drafts" : unreadNotices > 0 ? "Unread Notices" : "Queue Clear",
          pct: attentionTotal > 0 ? Math.min(100, attentionTotal * 18) : 100,
          icon: Activity,
          tone: "green" as const,
        },
      ],
      quickLinks: [
        { href: "/app/succession", label: "Succession Planning", icon: GitBranch },
        { href: "/app/tasks", label: "Tasks & Activity Tracker", icon: ListChecks },
        { href: "/app/talent", label: "Talent Management", icon: Sparkles },
      ],
    };
  }, [account?.platformRole, asOfToday, currentYear, data, isEmployee, isPlatform, me, orgName, planningPeriod, user]);

  // Automated typewriter effect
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
    }, 22);
    return () => window.clearInterval(id);
  }, [liveContext.message]);

  // Rotating live highlight ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % liveContext.highlights.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [liveContext.highlights.length]);

  const dashboardHref = nextTarget || (isPlatform ? "/app/platform" : "/app");

  const handleStartWork = useCallback(() => {
    if (entering) return;
    setEntering(true);
    router.push(dashboardHref);
  }, [dashboardHref, entering, router]);

  // Enter key shortcut to launch dashboard seamlessly
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== "button" && tag !== "a" && tag !== "input") {
          handleStartWork();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleStartWork]);

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    setPointer({ x, y });
  }

  const typedMessage = liveContext.message.slice(0, typedCount);
  const doneTyping = typedCount >= liveContext.message.length;
  const isDark = mode === "dark";

  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (Math.max(4, Math.min(100, liveContext.ringValue)) / 100) * ringCircumference;

  const GreetingIcon = timeMeta.period === "morning" ? Sunrise : timeMeta.period === "afternoon" ? Sun : Sunset;

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      className="relative flex min-h-screen flex-col justify-between overflow-hidden px-4 py-5 sm:px-8 sm:py-7"
      style={{
        background: isDark ? "#06140D" : "#F6FBF8",
      }}
    >
      {/* Interactive Cursor-Tracking TechHub Aurora Glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 transition-opacity duration-500"
        style={{
          background: isDark
            ? `radial-gradient(620px circle at ${pointer.x}% ${pointer.y}%, rgba(234, 145, 33, 0.14), transparent 55%), radial-gradient(880px circle at ${100 - pointer.x}% ${100 - pointer.y}%, rgba(14, 122, 64, 0.28), transparent 60%)`
            : `radial-gradient(620px circle at ${pointer.x}% ${pointer.y}%, rgba(234, 145, 33, 0.14), transparent 55%), radial-gradient(880px circle at ${100 - pointer.x}% ${100 - pointer.y}%, rgba(14, 122, 64, 0.15), transparent 60%)`,
        }}
      />

      {/* Animated Floating Aurora Orbs */}
      <motion.div
        aria-hidden
        animate={{ x: [0, 38, -18, 0], y: [0, -28, 22, 0], scale: [1, 1.12, 0.96, 1] }}
        transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed -left-24 -top-24 h-[28rem] w-[28rem] rounded-full blur-3xl"
        style={{ background: isDark ? "rgba(14, 122, 64, 0.34)" : "rgba(14, 122, 64, 0.2)" }}
      />
      <motion.div
        aria-hidden
        animate={{ x: [0, -42, 24, 0], y: [0, 30, -24, 0], scale: [1, 1.15, 0.94, 1] }}
        transition={{ duration: 19, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed -bottom-28 -right-20 h-[30rem] w-[30rem] rounded-full blur-3xl"
        style={{ background: isDark ? "rgba(215, 105, 9, 0.28)" : "rgba(234, 145, 33, 0.22)" }}
      />
      <motion.div
        aria-hidden
        animate={{ x: [0, 26, -26, 0], y: [0, 22, -14, 0] }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        className="pointer-events-none fixed left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: isDark ? "rgba(34, 197, 94, 0.14)" : "rgba(17, 146, 77, 0.11)" }}
      />

      {/* Subtle Architectural Grid Mesh */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage: isDark
            ? "linear-gradient(rgba(196,242,222,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(196,242,222,0.045) 1px, transparent 1px)"
            : "linear-gradient(rgba(14,122,64,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(14,122,64,0.055) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse 80% 75% at 50% 48%, #000 35%, transparent 100%)",
        }}
      />

      {/* Floating Luminous Particles */}
      {AMBIENT_SPARKS.map((spark) => (
        <motion.span
          key={spark.id}
          aria-hidden
          initial={{ opacity: 0.2, y: 0 }}
          animate={{ opacity: [0.18, 0.72, 0.18], y: [-14, 14, -14], scale: [0.85, 1.2, 0.85] }}
          transition={{ duration: spark.dur, delay: spark.delay, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none fixed rounded-full"
          style={{
            left: spark.left,
            top: spark.top,
            width: spark.size,
            height: spark.size,
            background: spark.color,
            boxShadow: `0 0 14px ${spark.color}`,
          }}
        />
      ))}

      {/* Top Navigation & Live Clock Bar */}
      <motion.header
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/85 px-4 py-2.5 shadow-sm backdrop-blur-xl sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-3">
          {isPlatform ? (
            <ShieldMark className="h-10 w-10 shrink-0 rounded-xl shadow-md" />
          ) : (
            <div className="relative shrink-0">
              <span
                className="absolute -inset-0.5 rounded-xl opacity-60 blur-[2px]"
                style={{ background: "linear-gradient(135deg, #0E7A40, #EA9121)" }}
                aria-hidden
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={orgLogo || "/brand/techhubafrica-icon.jpg?v=4"}
                alt={orgName}
                className="relative h-10 w-10 rounded-xl border border-white/60 bg-white object-contain p-1 shadow-sm"
              />
            </div>
          )}
          <div className="min-w-0 leading-tight">
            <p className="display truncate text-sm font-extrabold text-[var(--ink)] sm:text-base">
              Workforce Development &amp; Continuity
            </p>
            <p className="truncate text-xs font-semibold text-[#0E7A40] dark:text-[#4ADE80]">
              {isPlatform ? "TechHubAfrica · Control Plane" : orgName}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {clockText && (
            <div className="hidden items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--bg)]/70 px-3 py-1 text-xs font-semibold text-[var(--ink)] md:inline-flex">
              <Clock size={12} className="text-[#D76909]" />
              <span className="tabular-nums">{clockText}</span>
            </div>
          )}
          <span className="hidden items-center gap-1.5 rounded-full border border-[#0E7A40]/25 bg-[#0E7A40]/10 px-3 py-1 text-xs font-bold text-[#0E7A40] dark:text-[#4ADE80] sm:inline-flex">
            <span className="live-dot" /> Live Sync {syncPct}%
          </span>
          <button
            type="button"
            className="icon-btn grid"
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => void setMode(isDark ? "light" : "dark")}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </motion.header>

      {/* Main Mesmerizing Split Arrival Stage */}
      <main className="relative z-10 mx-auto my-6 w-full max-w-6xl sm:my-8">
        <div className="grid items-stretch gap-5 lg:grid-cols-[1.35fr_0.85fr]">
          {/* LEFT HERO STAGE */}
          <motion.section
            initial={{ opacity: 0, y: 24, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex flex-col justify-between overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--surface)]/92 shadow-2xl backdrop-blur-2xl"
          >
            {/* Animated Top TechHub Tri-Color Ribbon (Green -> White -> Orange) */}
            <div
              className="h-1.5 w-full"
              style={{
                background: "linear-gradient(90deg, #094F2A 0%, #0E7A40 35%, #22C55E 55%, #EA9121 80%, #D76909 100%)",
              }}
            />

            {/* Rich TechHub Green Hero Header */}
            <div
              className="relative overflow-hidden px-6 py-7 text-white sm:px-9 sm:py-8"
              style={{
                background:
                  "radial-gradient(520px 280px at 94% 6%, rgba(234, 145, 33, 0.45), transparent 60%), radial-gradient(360px 220px at 6% 100%, rgba(34, 197, 94, 0.25), transparent 65%), linear-gradient(135deg, #084524 0%, #0E7A40 52%, #11924D 100%)",
              }}
            >
              {/* Subtle glowing geometric rings inside header */}
              <motion.div
                aria-hidden
                animate={{ rotate: 360 }}
                transition={{ duration: 48, repeat: Infinity, ease: "linear" }}
                className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full border border-white/15"
              />
              <motion.div
                aria-hidden
                animate={{ rotate: -360 }}
                transition={{ duration: 64, repeat: Infinity, ease: "linear" }}
                className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-dashed border-[#EA9121]/35"
              />

              <div className="relative z-10 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-white backdrop-blur-md">
                  <GreetingIcon size={13} className="text-[#FDE68A]" /> {timeMeta.greeting}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/95">
                  <CheckCircle2 size={12} className="text-[#86EFAC]" /> {liveContext.roleLabel}
                </span>
                {!isPlatform && myPlacement && myPlacement.levels.slice(-1).map((lvl) => (
                  <span
                    key={lvl.name}
                    className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90"
                  >
                    <MapPin size={12} /> {lvl.name}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FBBF24]/50 bg-[#D76909]/90 px-3 py-1 text-xs font-bold text-white shadow-sm">
                  {planningPeriod}
                </span>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14, duration: 0.5 }}
                className="relative z-10 mt-5"
              >
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/75">
                  {dateText || "Workspace Ready"}
                </p>
                <h1 className="display mt-1.5 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
                  Welcome,{" "}
                  <span
                    className="welcome-gradient-text bg-clip-text text-transparent"
                    style={{
                      backgroundImage: "linear-gradient(95deg, #FFFFFF 0%, #FEF3C7 45%, #FDBA74 75%, #FFFFFF 100%)",
                    }}
                  >
                    {user.displayName}
                  </span>
                </h1>
                <div className="mt-4 flex items-center gap-2">
                  <span className="h-1 w-16 rounded-full bg-gradient-to-r from-[#EA9121] to-[#FDE68A]" />
                  <span className="h-1 w-4 rounded-full bg-white/60" />
                  <span className="h-1 w-2 rounded-full bg-[#86EFAC]" />
                </div>
              </motion.div>
            </div>

            {/* Body: Automated Live Briefing + Rotating Ticker + Hero CTA */}
            <div className="flex flex-1 flex-col justify-between space-y-6 px-6 py-6 sm:px-9 sm:py-8">
              <div className="space-y-4">
                {/* Automated Typewriter Card */}
                <div className="relative overflow-hidden rounded-2xl border border-[#0E7A40]/20 bg-gradient-to-br from-[#0E7A40]/[0.06] via-transparent to-[#D76909]/[0.06] p-4 sm:p-5 dark:border-[#4ADE80]/20 dark:from-[#0E7A40]/20 dark:to-[#D76909]/15">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.16em] text-[#0E7A40] dark:text-[#4ADE80]">
                      <Sparkles size={12} className="text-[#D76909]" /> Live Workspace Briefing
                    </span>
                    <span className="text-[0.68rem] font-semibold text-[var(--muted)]">
                      {doneTyping ? "Synchronized" : "Preparing briefing…"}
                    </span>
                  </div>
                  <p className="min-h-[4.5rem] text-sm leading-relaxed font-medium text-[var(--ink)] sm:text-base">
                    {typedMessage}
                    {!doneTyping && (
                      <span
                        className="ml-0.5 inline-block h-4 w-0.5 animate-pulse align-middle bg-[#D76909]"
                        aria-hidden
                      />
                    )}
                  </p>
                </div>

                {/* Live Rotating System Highlight Ticker */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/70 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#D76909]/15 text-[#D76909] dark:text-[#EA9121]">
                      <Zap size={14} />
                    </span>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <AnimatePresence mode="wait">
                        <motion.p
                          key={tickerIdx}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.32 }}
                          className="truncate text-xs font-semibold text-[var(--ink)] sm:text-sm"
                        >
                          {liveContext.highlights[tickerIdx]}
                        </motion.p>
                      </AnimatePresence>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {liveContext.highlights.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`Show highlight ${idx + 1}`}
                        onClick={() => setTickerIdx(idx)}
                        className="h-1.5 rounded-full transition-all"
                        style={{
                          width: idx === tickerIdx ? 18 : 6,
                          background: idx === tickerIdx ? "#D76909" : "var(--line)",
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Row: Start Work Hero CTA + Quick Jumps */}
              <div className="space-y-4 border-t border-[var(--line)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={handleStartWork}
                      disabled={entering}
                      className="welcome-btn-sheen group relative inline-flex items-center justify-center gap-3 overflow-hidden rounded-full px-8 py-4 text-sm font-extrabold tracking-wide text-white shadow-xl transition disabled:opacity-60 sm:text-base"
                      style={{
                        background: "linear-gradient(135deg, #0E7A40 0%, #11924D 42%, #D76909 100%)",
                        boxShadow: "0 14px 34px rgba(14, 122, 64, 0.32), 0 6px 18px rgba(215, 105, 9, 0.28)",
                      }}
                    >
                      <span className="relative z-10">{entering ? "Launching Dashboard…" : "Start Work"}</span>
                      <ArrowRight
                        size={19}
                        className="relative z-10 transition-transform duration-300 group-hover:translate-x-1"
                      />
                    </motion.button>
                    <span className="hidden rounded-full border border-[var(--line)] bg-[var(--bg)]/80 px-3 py-1.5 text-[0.7rem] font-semibold text-[var(--muted)] sm:inline-flex">
                      Press Enter ↵
                    </span>
                  </div>
                </div>

                {/* Role-Tailored Quick Jump Pills */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--muted)]">
                    <Compass size={12} className="text-[#0E7A40]" /> Quick Jump:
                  </span>
                  {liveContext.quickLinks.map((ql) => {
                    const QIcon = ql.icon;
                    return (
                      <Link
                        key={ql.href}
                        href={ql.href}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)]/75 px-3 py-1 text-xs font-semibold text-[var(--ink)] transition hover:border-[#0E7A40] hover:bg-[#0E7A40]/8 hover:text-[#0E7A40] dark:hover:text-[#4ADE80]"
                      >
                        <QIcon size={12} className="text-[#D76909]" />
                        {ql.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.section>

          {/* RIGHT COLUMN: Animated Readiness Halo + Live Telemetry Stack */}
          <div className="flex flex-col gap-4">
            {/* Animated Radial Halo Card */}
            <motion.section
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.16, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="relative overflow-hidden rounded-[26px] border border-[var(--line)] bg-[var(--surface)]/92 p-5 shadow-xl backdrop-blur-2xl sm:p-6"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0E7A40]/12 px-2.5 py-0.5 text-[0.68rem] font-extrabold uppercase tracking-wider text-[#0E7A40] dark:text-[#4ADE80]">
                    Live Pulse
                  </span>
                  <h2 className="display mt-2 text-xl font-extrabold text-[var(--ink)]">
                    {liveContext.ringLabel}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-[var(--muted)]">{liveContext.ringSub}</p>
                  <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#0E7A40] dark:text-[#4ADE80]">
                    <span className="h-2 w-2 rounded-full bg-[#0E7A40]" /> Green &amp; Active
                    <span className="ml-1 h-2 w-2 rounded-full bg-[#D76909]" /> Real-Time DB
                  </div>
                </div>

                {/* Animated SVG Progress Ring */}
                <div className="relative grid h-32 w-32 shrink-0 place-items-center">
                  <svg className="h-32 w-32 -rotate-90" viewBox="0 0 128 128">
                    <defs>
                      <linearGradient id="techhubRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#0E7A40" />
                        <stop offset="55%" stopColor="#22C55E" />
                        <stop offset="100%" stopColor="#EA9121" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke={isDark ? "rgba(196,242,222,0.12)" : "#E6F2EB"}
                      strokeWidth="10"
                    />
                    <motion.circle
                      cx="64"
                      cy="64"
                      r={ringRadius}
                      fill="none"
                      stroke="url(#techhubRingGrad)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      initial={{ strokeDashoffset: ringCircumference }}
                      animate={{ strokeDashoffset: ringOffset }}
                      transition={{ duration: 1.25, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="display text-2xl font-extrabold text-[var(--ink)]">
                      <AnimatedNumber value={liveContext.ringValue} suffix="%" />
                    </span>
                    <span className="text-[0.62rem] font-bold uppercase tracking-wider text-[var(--muted)]">
                      Ready
                    </span>
                  </div>
                </div>
              </div>
            </motion.section>

            {/* 3 Staggered Live Connected Telemetry Cards */}
            <div className="grid flex-1 gap-3.5">
              {liveContext.cards.map((card, idx) => {
                const Icon = card.icon;
                const isOrange = card.tone === "orange";
                const accentHex = isOrange ? "#D76909" : "#0E7A40";
                const gradient = isOrange
                  ? "linear-gradient(90deg, #D76909, #EA9121)"
                  : "linear-gradient(90deg, #094F2A, #11924D)";
                return (
                  <motion.article
                    key={card.label}
                    initial={{ opacity: 0, x: 24, y: 8 }}
                    animate={{ opacity: 1, x: 0, y: 0 }}
                    transition={{ delay: 0.24 + idx * 0.1, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    whileHover={{ y: -3, scale: 1.01 }}
                    className="group relative overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]/92 p-4 shadow-md backdrop-blur-xl transition-colors hover:border-[#0E7A40]/45"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl shadow-sm transition-transform duration-300 group-hover:scale-105"
                          style={{
                            background: isOrange
                              ? isDark
                                ? "rgba(215, 105, 9, 0.24)"
                                : "#FFF3E6"
                              : isDark
                                ? "rgba(14, 122, 64, 0.26)"
                                : "#E6F5EC",
                            color: isOrange && isDark ? "#FDBA74" : !isOrange && isDark ? "#4ADE80" : accentHex,
                          }}
                        >
                          <Icon size={20} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                            {card.label}
                          </p>
                          <p className="truncate text-xs font-medium text-[var(--muted)]/90">{card.note}</p>
                        </div>
                      </div>
                      <p className="display shrink-0 text-3xl font-extrabold text-[var(--ink)]">
                        <AnimatedNumber value={card.num} suffix={card.suffix} />
                      </p>
                    </div>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(10, Math.min(100, card.pct))}%` }}
                        transition={{ duration: 0.9, delay: 0.35 + idx * 0.12, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full rounded-full"
                        style={{ background: gradient }}
                      />
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Brand Footer */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.45, duration: 0.5 }}
        className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 text-xs font-medium text-[var(--muted)]"
      >
        <span className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#0E7A40]" />
          <span className="h-2 w-2 rounded-full bg-[#D76909]" />
          Workforce Development &amp; Continuity · Powered by TechHubAfrica
        </span>
        <span>{asOfToday}</span>
      </motion.footer>
    </div>
  );
}
