"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import {
  AlertTriangle, Award, BarChart3, Bell, BookOpen, Briefcase, Building2, CalendarDays, Check, CheckCircle2, ClipboardCheck, Copy, ExternalLink, FileBarChart2, FileText, Flag, Gauge, GitBranch, Globe2, GraduationCap, HeartPulse,
  ChevronDown, CreditCard, Inbox, Info, KeyRound, LayoutDashboard, Library, LifeBuoy, ListChecks, Lock, LogOut, Mail, MapPin, Megaphone, Menu, MessageSquare, Moon, Network, Palette, PanelLeft, Route, Scale, ScrollText, Search, Settings, Shield, ShieldAlert, SlidersHorizontal, Sparkles, Sun, Trash2, UserCheck, Users, Workflow, Wrench, X,
} from "lucide-react";
import { AssistantPanel } from "@/components/assistant/panel";
import { ProfileHost } from "@/components/workspace/person-sheet";
import { ShieldMark } from "@/components/marketing/chrome";
import { initials } from "@/components/workspace/console";
import { answerAssistantQuery, getAssistantContextLabel, getContextualPrompts, type AiChatTurn } from "@/lib/ai-engine";
import {
  acknowledgeAnnouncementAction,
  exitSupportAccessAction,
  respondSupportAccessAction,
  syncWorkspaceSnapshotAction,
} from "@/lib/suite-actions";
import { NoticeModal } from "@/components/workspace/bulk-bar";
import { IdleSessionGuard } from "@/components/workspace/idle-session-guard";
import type { Notice, PlatformPermission, SystemAnnouncement } from "@/lib/types";
import { can, type Permission } from "@/lib/permissions";
import { PLATFORM_LABEL, hasPlatformPermission, resolvePlatformConfig, visibleAnnouncementsForUser } from "@/lib/suite";
import { fullName, peopleInScope, resolvePlacement } from "@/lib/scope";
import { LanguageSwitch } from "@/components/language-switch";
import { Face } from "@/components/workspace/console";
import { ALL_PLAN_ENTITLEMENTS, requiredEntitlementForNavKey, requiredEntitlementForPath } from "@/lib/payment-types";
import { useWorkspace } from "@/components/workspace/state";

type Item = { href: string; key: string; perm?: Permission; also?: Permission; platformPerm?: PlatformPermission };

const ICONS: Record<string, typeof LayoutDashboard> = {
  "mod.dashboard": LayoutDashboard,
  "mod.tasks": ListChecks,
  "mod.organisation": Building2,
  "mod.structure": Network,
  "mod.employees": Users,
  "mod.positions": Briefcase,
  "mod.competency": Library,
  "mod.succession": GitBranch,
  "mod.talent": Award,
  "mod.assessment": ClipboardCheck,
  "mod.readiness": Gauge,
  "mod.development": GraduationCap,
  "mod.training": BookOpen,
  "mod.career": Route,
  "mod.approvals": Workflow,
  "mod.reports": BarChart3,
  "mod.notices": Bell,
  "mod.security": Shield,
  "mod.support": LifeBuoy,
  "mod.settings": SlidersHorizontal,
  "plat.home": LayoutDashboard,
  "plat.orgs": Building2,
  "plat.accounts": UserCheck,
  "plat.network": Network,
  "plat.plans": CreditCard,
  "plat.support": LifeBuoy,
  "plat.usage": Gauge,
  "plat.reports": FileBarChart2,
  "plat.staff": Users,
  "plat.config": SlidersHorizontal,
  "plat.audit": ScrollText,
  "plat.trash": Trash2,
  "app.inbox": Inbox,
  "app.leave": CalendarDays,
  "app.okr": Flag,
  "app.analytics": BarChart3,
  "app.calibration": Scale,
  "app.wellbeing": HeartPulse,
  "app.invites": Mail,
  "app.messages": MessageSquare,
  "app.brand": Palette,
  "app.companySetup": Palette,
  "app.whiteLabel": Globe2,
  "app.billing": CreditCard,
  "app.governance": ScrollText,
  "app.admin": FileText,
};

const GROUPS: { label: string; items: Item[] }[] = [
  { label: "nav.suite", items: [
    { href: "/app", key: "mod.dashboard" },
    { href: "/app/organisation", key: "mod.organisation" },
    { href: "/app/org", key: "mod.structure", perm: "org.manage", also: "people.view" },
    { href: "/app/positions", key: "mod.positions", perm: "succession.view" },
    { href: "/app/competencies", key: "mod.competency", perm: "succession.view" },
    { href: "/app/talent", key: "mod.talent", perm: "people.view" },
    { href: "/app/tasks", key: "mod.tasks" },
    { href: "/app/people", key: "mod.employees", perm: "people.view" },
    { href: "/app/succession", key: "mod.succession" },
    { href: "/app/performance", key: "mod.assessment", perm: "kpi.view" },
    { href: "/app/readiness", key: "mod.readiness" },
    { href: "/app/development", key: "mod.development" },
    { href: "/app/training", key: "mod.training" },
    { href: "/app/career", key: "mod.career" },
    { href: "/app/workflows", key: "mod.approvals", perm: "workflow.edit", also: "succession.edit" },
    { href: "/app/reports", key: "mod.reports" },
    { href: "/app/notifications", key: "mod.notices" },
    { href: "/app/security", key: "mod.security", perm: "audit.view" },
    { href: "/app/support", key: "mod.support" },
    { href: "/app/settings", key: "mod.settings" },
  ]},
  { label: "nav.tools", items: [
    { href: "/app/company-setup", key: "app.companySetup", perm: "brand.edit" },
    { href: "/app/white-label", key: "app.whiteLabel", perm: "brand.edit" },
    { href: "/app/billing", key: "app.billing", perm: "org.settings" },
    { href: "/app/leave", key: "app.leave", perm: "leave.request", also: "audit.view" },
    { href: "/app/invites", key: "app.invites", perm: "invites.manage", also: "people.edit" },
    { href: "/app/messages", key: "app.messages", perm: "messages.use" },
    { href: "/app/inbox", key: "app.inbox", perm: "ai.review", also: "org.settings" },
    { href: "/app/analytics", key: "app.analytics", perm: "insights.view" },
    { href: "/app/calibration", key: "app.calibration", perm: "calibration.view" },
    { href: "/app/okr", key: "app.okr", perm: "kpi.view" },
    { href: "/app/wellbeing", key: "app.wellbeing" },
    { href: "/app/governance", key: "app.governance", perm: "governance.view" },
    { href: "/app/audit", key: "plat.audit", perm: "audit.view" },
    { href: "/app/admin", key: "app.admin", perm: "people.edit" },
  ]},
];

const EMPLOYEE_GROUPS: { label: string; items: Item[] }[] = [
  {
    label: "My Workspace",
    items: [
      { href: "/app", key: "mod.dashboard" },
      { href: "/app/tasks", key: "mod.tasks" },
      { href: "/app/leave", key: "app.leave", perm: "leave.request" },
      { href: "/app/performance", key: "mod.assessment", perm: "kpi.view" },
      { href: "/app/development", key: "mod.development" },
      { href: "/app/training", key: "mod.training" },
      { href: "/app/career", key: "mod.career" },
    ],
  },
  {
    label: "Connect & Support",
    items: [
      { href: "/app/messages", key: "app.messages", perm: "messages.use" },
      { href: "/app/notifications", key: "mod.notices" },
      { href: "/app/wellbeing", key: "app.wellbeing" },
      { href: "/app/support", key: "mod.support" },
      { href: "/app/settings", key: "mod.settings" },
    ],
  },
];

const PLATFORM: { label: string; items: Item[] }[] = [
  { label: "plat.operate", items: [
    { href: "/app/platform", key: "plat.home", platformPerm: "platform.dashboard" },
    { href: "/app/platform/organisations", key: "plat.orgs", platformPerm: "platform.orgs.view" },
    { href: "/app/platform/accounts", key: "plat.accounts", platformPerm: "platform.orgs.view" },
    { href: "/app/platform/network", key: "plat.network", platformPerm: "platform.orgs.view" },
    { href: "/app/platform/subscriptions", key: "plat.plans", platformPerm: "platform.subscriptions" },
    { href: "/app/platform/support", key: "plat.support", platformPerm: "platform.support.chat" },
  ]},
  { label: "plat.system", items: [
    { href: "/app/platform/usage", key: "plat.usage", platformPerm: "platform.usage" },
    { href: "/app/platform/reports", key: "plat.reports", platformPerm: "platform.usage" },
    { href: "/app/platform/audit", key: "plat.audit", platformPerm: "platform.audit" },
    { href: "/app/platform/trash", key: "plat.trash", platformPerm: "platform.orgs.manage" },
    { href: "/app/platform/staff", key: "plat.staff", platformPerm: "platform.staff.manage" },
    { href: "/app/platform/configuration", key: "plat.config", platformPerm: "platform.config" },
  ]},
];

function allowed(role: Parameters<typeof can>[0], item: Item) {
  if (item.key === "app.whiteLabel") return role === "institution_admin";
  if (!item.perm) return true;
  if (can(role, item.perm)) return true;
  if (item.also && can(role, item.also)) return true;
  return false;
}

export function Shell({ children }: { children: ReactNode }) {
  const { data, setData, user, t, copy, tx, mode, setMode, locale, setLocale, orgName, orgLogo, pack, activePlan, hasPlanFeature, currentYear, selectedYear, setSelectedYear, availableYears } = useWorkspace();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const notesRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(false);
  const [activeNoticeId, setActiveNoticeId] = useState<string | null>(null);
  const [assist, setAssist] = useState(false);
  const [assistExpanded, setAssistExpanded] = useState(false);
  const [assistKick, setAssistKick] = useState<string | undefined>();
  const [accountOpen, setAccountOpen] = useState(false);
  const [copiedPortal, setCopiedPortal] = useState(false);
  const [shellError, setShellError] = useState("");
  const [railClock, setRailClock] = useState("");
  const [impersonationLeft, setImpersonationLeft] = useState("");
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [exitNote, setExitNote] = useState("");
  const [exitingAssist, setExitingAssist] = useState(false);
  const [accessBusyId, setAccessBusyId] = useState<string | null>(null);
  const [openAnnouncement, setOpenAnnouncement] = useState<SystemAnnouncement | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setAccountOpen(false);
    setMenu(false);
    const surface = user.role === "super_admin" ? "platform" : "workspace";
    const fallback = user.loginOrigin || (user.role === "super_admin" ? "/admin" : "/login");
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-aegis-surface": surface,
        },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ surface }),
      });
      const data = res.ok ? await res.json().catch(() => null) : null;
      const target = typeof data?.redirectTo === "string" && data.redirectTo ? data.redirectTo : fallback;
      window.location.assign(target);
    } catch {
      window.location.assign(`/api/auth/logout?surface=${surface}`);
    }
  }
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  const [query, setQuery] = useState("");
  const mine = data.notices.filter((notice) => notice.userId === user.id);
  const activeNotice: Notice | undefined = activeNoticeId ? mine.find((n) => n.id === activeNoticeId) : undefined;
  const unread = mine.filter((notice) => !notice.read).length;
  const unreadMail = (data.messages ?? []).filter((message) => message.toUserId === user.id && !message.read).length;
  const openMyTasks = user.personId
    ? (data.tasks ?? []).filter((task) => task.assigneePersonId === user.personId && task.status !== "completed").length
    : 0;
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;
  const myTickets = user.role === "super_admin"
    ? data.tickets
    : data.tickets.filter((ticket) => ticket.orgId === primaryOrgId || ticket.createdByUserId === user.id);
  const unreadSupportReplies = myTickets.reduce((count, ticket) => {
    const incomingRole = user.role === "super_admin" ? "user" : "platform_admin";
    return count + (ticket.messages ?? []).filter((m) => m.senderRole === incomingRole && !m.read).length;
  }, 0);
  const people = peopleInScope(data, user).filter((person) => person.status !== "separated");
  const account = data.users.find((row) => row.id === user.id);
  const myPerson = data.people.find((person) => person.id === user.personId);
  const myPlacement = useMemo(
    () => (user.role === "super_admin" ? null : resolvePlacement(data, myPerson, pack)),
    [data, myPerson, pack, user.role],
  );
  const hasDelegatedAudit =
    user.role !== "super_admin" &&
    (data.tenant.settings?.auditAccessUserIds ?? []).includes(user.id);
  const source =
    user.role === "super_admin"
      ? PLATFORM
      : user.role === "employee"
        ? hasDelegatedAudit
          ? [
              ...EMPLOYEE_GROUPS,
              {
                label: "Audit & Compliance",
                items: [{ href: "/app/audit", key: "plat.audit" }],
              },
            ]
          : EMPLOYEE_GROUPS
        : GROUPS;
  const nav = source
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (user.role === "super_admin") {
          if (item.href === "/app/platform/configuration") {
            return (
              hasPlatformPermission(account, "platform.config") ||
              hasPlatformPermission(account, "platform.staff.manage") ||
              hasPlatformPermission(account, "platform.announcements")
            );
          }
          if (!item.platformPerm) return true;
          return hasPlatformPermission(account, item.platformPerm);
        }
        if (item.href === "/app/audit" && hasDelegatedAudit) return true;
        return allowed(user.role, item);
      }),
    }))
    .filter((group) => group.items.length);
  const platformDuty = account?.platformRole ? PLATFORM_LABEL[account.platformRole] : "";
  const cfg = resolvePlatformConfig(data.platformConfig);
  const activeAnnouncements = useMemo(() => visibleAnnouncementsForUser(data, user), [data, user]);
  const pendingAccessTickets = useMemo(() => {
    if (user.role === "super_admin" || user.impersonation) return [];
    return data.tickets.filter(
      (t) =>
        t.accessRequest?.status === "pending" &&
        (t.accessRequest.targetUserId === user.id || user.role === "institution_admin"),
    );
  }, [data.tickets, user.id, user.impersonation, user.role]);
  const openTickets = data.tickets.filter((ticket) => ticket.status !== "closed").length;
  const pendingAiIds = useMemo(
    () =>
      user.role !== "super_admin" && can(user.role, "ai.review")
        ? data.ai.filter((item) => item.status === "pending").map((item) => item.id)
        : [],
    [data.ai, user.role],
  );
  const aiSeenStorageKey = `wdc:seen-ai-drafts:${data.tenant.id}:${user.id}`;
  const [seenAiIds, setSeenAiIds] = useState<string[]>([]);
  const isInboxOpen = path === "/app/inbox" || path.startsWith("/app/inbox/");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(aiSeenStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSeenAiIds(parsed.filter((item): item is string => typeof item === "string"));
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setSeenAiIds([]);
  }, [aiSeenStorageKey]);

  useEffect(() => {
    if (!isInboxOpen || pendingAiIds.length === 0) return;
    setSeenAiIds((prev) => {
      const nextSet = new Set(prev);
      let changed = false;
      for (const id of pendingAiIds) {
        if (!nextSet.has(id)) {
          nextSet.add(id);
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = Array.from(nextSet);
      try {
        window.localStorage.setItem(aiSeenStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [isInboxOpen, pendingAiIds, aiSeenStorageKey]);

  const unseenAiCount = useMemo(() => {
    if (isInboxOpen || pendingAiIds.length === 0) return 0;
    const seen = new Set(seenAiIds);
    return pendingAiIds.filter((id) => !seen.has(id)).length;
  }, [isInboxOpen, pendingAiIds, seenAiIds]);
  const homeHref = user.role === "super_admin" ? "/app/platform" : "/app";
  const portal = account?.portalCode ? `/portal/${account.portalCode}` : "";
  const aiContextLabel = getAssistantContextLabel(path, user.role);
  const aiPrompts = useMemo(() => getContextualPrompts(user, path), [path, user]);

  function assistReply(question: string, history: AiChatTurn[] = []) {
    return answerAssistantQuery(
      data,
      user,
      question,
      path,
      {
        kpi: t("kpi"),
        leave: t("leave"),
        successor: t("successor"),
        employees: t("employees"),
      },
      history,
    );
  }

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = nav.flatMap((group) => group.items.map((item) => ({ href: item.href, label: copy(item.key) })));
    if (!q) return pages.slice(0, 8);
    if (user.role === "super_admin") {
      const places = data.platformOrgs.flatMap((org) => [
        { href: `/app/platform/organisations?org=${org.id}`, label: org.name },
        ...(org.units ?? [])
          .filter((unit) => unit.kind === "region" || unit.kind === "country" || unit.kind === "branch")
          .map((unit) => ({ href: `/app/platform/network#${org.id}`, label: `${unit.name} · ${org.name}` })),
      ]);
      return [...pages, ...places].filter((item) => item.label.toLowerCase().includes(q)).slice(0, 8);
    }
    const folks = people.map((person) => ({ href: "/app/people", label: fullName(person) }));
    return [...pages, ...folks].filter((item) => item.label.toLowerCase().includes(q)).slice(0, 8);
  }, [copy, data.platformOrgs, nav, people, query, user.role]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setAssist((value) => !value);
      }
      if (event.key === "Escape") {
        setOpen(false);
        setNotes(false);
        setAccountOpen(false);
        setAssist(false);
        setAssistKick(undefined);
      }
    }
    function onOpenAi(event: Event) {
      const detail = (event as CustomEvent<{ prompt?: string }>).detail;
      setAssist(true);
      if (detail?.prompt) {
        setAssistKick(`ext:${Date.now()}:${detail.prompt}`);
      }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("aegis:open-ai", onOpenAi);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("aegis:open-ai", onOpenAi);
    };
  }, []);

  useEffect(() => {
    setMenu(false);
    setAccountOpen(false);
    setNotes(false);
    setAssist(false);
    setAssistKick(undefined);
    setShellError("");
  }, [path]);

  useEffect(() => {
    if (!menu) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [menu]);

  useEffect(() => {
    const saved = window.localStorage.getItem("aegis-rail");
    if (saved === "collapsed") setCollapsed(true);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dayPart = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(now);
      const timePart = new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(now);
      setRailClock(`${dayPart} • ${timePart}`);
    };
    updateClock();
    const id = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!user.impersonation?.expiresAt) {
      setImpersonationLeft("");
      return;
    }
    const updateRemaining = () => {
      const ms = new Date(user.impersonation!.expiresAt).getTime() - Date.now();
      if (ms <= 0) {
        setImpersonationLeft("Expired");
        return;
      }
      const mins = Math.floor(ms / 60000);
      const secs = Math.floor((ms % 60000) / 1000);
      setImpersonationLeft(`${mins}m ${String(secs).padStart(2, "0")}s`);
    };
    updateRemaining();
    const id = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(id);
  }, [user.impersonation]);

  useEffect(() => {
    let inFlight = false;
    const sync = () => {
      if (document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;
      void syncWorkspaceSnapshotAction()
        .then((res) => {
          if (res.ok && "impersonationEnded" in res && res.impersonationEnded) {
            router.push(res.redirectTo || "/app/platform/support");
            router.refresh();
            return;
          }
          if (res.ok && res.snapshot) setData(res.snapshot);
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    const interval = window.setInterval(sync, 20000);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [router, setData]);

  useEffect(() => {
    function onPointer(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[data-lang-menu="true"]')) return;
      if (notesRef.current && target && !notesRef.current.contains(target)) setNotes(false);
      if (accountRef.current && target && !accountRef.current.contains(target)) setAccountOpen(false);
      document.querySelectorAll("details.row-menu[open]").forEach((node) => {
        if (target && !node.contains(target)) node.removeAttribute("open");
      });
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, []);

  useEffect(() => {
    if (user.role === "super_admin" && !path.startsWith("/app/platform")) router.replace("/app/platform");
  }, [path, router, user.role]);

  if (path === "/app/welcome" || path === "/app/platform/welcome") {
    return (
      <>
        <IdleSessionGuard />
        {children}
      </>
    );
  }

  return (
    <div className={`${collapsed ? "app-frame is-collapsed" : "app-frame"}${user.role === "super_admin" ? " is-platform" : ""}`}>
      <IdleSessionGuard />
      {menu && <button type="button" className="nav-scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
      <aside className={menu ? "rail open" : "rail"}>
        <div className="brand-row">
          <Link href={homeHref} className="brand-lockup min-w-0">
            {user.role === "super_admin" ? (
              <ShieldMark className="h-9 w-9 shrink-0 drop-shadow-[0_4px_12px_rgba(215,105,9,0.45)]" />
            ) : orgLogo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img key={orgLogo} src={orgLogo} alt={orgName} className="h-9 w-9 shrink-0 rounded-lg bg-white/95 object-contain p-0.5 ring-1 ring-white/25" />
            ) : (
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold text-white ring-1 ring-white/20"
                style={{ background: "var(--primary)" }}
              >
                {initials(orgName)}
              </span>
            )}
            <span className="min-w-0">
              <span className="display block truncate text-[0.98rem] font-bold leading-tight tracking-tight" style={{ color: "var(--rail-ink)" }}>
                {user.role === "super_admin" ? "Workforce Development & Continuity" : orgName}
              </span>
              <small className="brand-sub block truncate">
                {user.role === "super_admin" ? tx("TechHubAfrica · Control Plane") : data.tenant.sectorLabel}
              </small>
            </span>
          </Link>
          <button
            type="button"
            className="rail-collapse"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => {
              if (window.innerWidth < 768) {
                setMenu(false);
                return;
              }
              setCollapsed((value) => {
                const next = !value;
                window.localStorage.setItem("aegis-rail", next ? "collapsed" : "open");
                return next;
              });
            }}
          >
            <PanelLeft size={16} className="hidden md:block" />
            <X size={16} className="block md:hidden" />
          </button>
        </div>
        {user.role === "super_admin" && (
          <p className="rail-section-label mt-1">{tx("Platform Console")}</p>
        )}
        <nav className="mt-2 block flex-1 space-y-3 overflow-auto">
          {nav.map((group) => (
            <div key={group.label}>
              {user.role !== "super_admin" && <p className="rail-section-label">{copy(group.label)}</p>}
              {group.items.map((item) => {
                const on = path === item.href;
                const Icon = ICONS[item.key] ?? Sparkles;
                const reqFeature = user.role !== "super_admin" ? requiredEntitlementForNavKey(item.key) : null;
                const planLocked = Boolean(reqFeature && !hasPlanFeature(reqFeature));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${on ? "nav-link on" : "nav-link"}${planLocked ? " opacity-65" : ""}`}
                    title={planLocked ? `Upgrade from ${activePlan.name} to unlock ${copy(item.key)}` : undefined}
                    onClick={() => setMenu(false)}
                  >
                    {on && (
                      <motion.span
                        layoutId="rail-active-pill"
                        className="nav-link-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      />
                    )}
                    <Icon size={16} className="shrink-0" />
                    <span className="truncate">{copy(item.key)}</span>
                    {planLocked && <Lock size={12} className="ml-auto shrink-0 opacity-70" />}
                    {!planLocked && item.key === "mod.tasks" && openMyTasks > 0 && <span className="badge ml-auto">{openMyTasks}</span>}
                    {!planLocked && item.key === "app.inbox" && unseenAiCount > 0 && <span className="badge ml-auto">{unseenAiCount}</span>}
                    {!planLocked && item.key === "app.messages" && unreadMail > 0 && <span className="badge ml-auto">{unreadMail}</span>}
                    {!planLocked && item.key === "mod.support" && unreadSupportReplies > 0 && <span className="badge ml-auto">{unreadSupportReplies}</span>}
                    {item.key === "plat.support" && (unreadSupportReplies > 0 || openTickets > 0) && (
                      <span className="badge ml-auto">{unreadSupportReplies || openTickets}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="rail-foot mt-3 border-t border-white/10 px-1 pt-2.5">
          <div className="rail-status-card">
            <div className="rail-status-row">
              <span className="live-dot" />
              <span>System Online</span>
            </div>
            {railClock && <p className="rail-status-time" suppressHydrationWarning>{railClock}</p>}
          </div>
          {user.role === "super_admin" ? (
            <>
              <button
                type="button"
                className="nav-link mt-2 w-full"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                <LogOut size={16} />
                <span>{signingOut ? "Signing out..." : copy("app.signout")}</span>
              </button>
              <div className="rail-version">
                <span className="truncate">Workforce Development &amp; Continuity</span>
                <span className="shrink-0">v1.0.0</span>
              </div>
            </>
          ) : (
            <>
              <div className="account-chip mt-2.5 px-1">
                {user.role === "institution_admin" || (!account?.avatarDataUrl && !myPerson?.avatarDataUrl) ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    key={orgLogo || "default-org-logo"}
                    src={orgLogo || "/brand/techhubafrica-icon.jpg?v=4"}
                    alt={orgName}
                    className="h-8 w-8 shrink-0 rounded-full border border-white/25 bg-white object-contain p-0.5 shadow-xs"
                  />
                ) : (
                  <Face
                    name={user.displayName}
                    src={account?.avatarDataUrl || myPerson?.avatarDataUrl}
                    sex={myPerson?.sex ?? account?.sex}
                    size={32}
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{user.displayName}</p>
                </div>
              </div>
              <button
                type="button"
                className="nav-link mt-2 w-full"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                <LogOut size={16} />
                <span>{signingOut ? "Signing out..." : copy("app.signout")}</span>
              </button>
              <div className="rail-version">
                <span className="truncate">Workforce Development &amp; Continuity</span>
                <span className="shrink-0">v1.0.0</span>
              </div>
            </>
          )}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="workspace-bar flex items-center gap-2 px-3 py-2.5 md:gap-3 md:px-5 md:py-3">
          <motion.div className="nav-progress" style={{ scaleX }} />
          <button type="button" className="icon-btn grid md:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={16} /></button>
          <Link href={homeHref} className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
            {user.role === "super_admin" ? (
              <ShieldMark className="h-7 w-7 shrink-0" />
            ) : orgLogo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img key={orgLogo} src={orgLogo} alt={orgName} className="h-7 w-7 shrink-0 rounded-lg bg-white/95 object-contain p-0.5 ring-1 ring-black/10" />
            ) : (
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[0.65rem] font-bold text-white" style={{ background: "var(--primary)" }}>{initials(orgName)}</span>
            )}
            <span className="truncate text-sm font-bold tracking-tight text-[var(--ink)]">
              {user.role === "super_admin" ? "Workforce Development & Continuity" : orgName}
            </span>
          </Link>
          {user.role !== "super_admin" && (
            <div className="flex items-center gap-2">
              <Link href="/app" className="hidden items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold lg:inline-flex">
                {orgLogo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img key={orgLogo} src={orgLogo} alt={orgName} className="h-5 w-5 rounded-md bg-white/95 object-contain p-0.5" />
                ) : (
                  <span className="grid h-5 w-5 place-items-center rounded-md text-[0.6rem] font-bold text-white" style={{ background: "var(--primary)" }}>{initials(orgName)}</span>
                )}
                <span className="max-w-[10rem] truncate">{orgName}</span>
              </Link>
              <label
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  selectedYear !== currentYear
                    ? "border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
                }`}
                title="Switch active reporting & history year"
              >
                <CalendarDays size={14} className={selectedYear !== currentYear ? "text-amber-600 dark:text-amber-400" : "text-[var(--primary)]"} />
                <span className="hidden xl:inline text-[var(--muted)]">Year:</span>
                <select
                  aria-label="Select organisation year"
                  className="cursor-pointer bg-transparent font-bold outline-none"
                  value={String(selectedYear)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedYear(val === "all" ? "all" : Number(val));
                  }}
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={String(yr)} className="bg-[var(--surface)] text-[var(--ink)]">
                      {yr === currentYear ? `${yr} (Current)` : String(yr)}
                    </option>
                  ))}
                  <option value="all" className="bg-[var(--surface)] text-[var(--ink)]">
                    All Years
                  </option>
                </select>
              </label>
            </div>
          )}
          <button type="button" className="command-btn group hidden md:inline-flex" onClick={() => setOpen(true)}>
            <span className="command-ico" aria-hidden>
              <Search size={14} />
            </span>
            <span className="min-w-0 flex-1 truncate text-left">
              {user.role === "super_admin" ? tx("Search organisations, accounts, plans…") : tx("Search people, leave, succession…")}
            </span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="bar-tools ml-auto flex shrink-0 items-center gap-1.5">
            <button type="button" className="icon-btn mobile-only" aria-label={copy("ui.search")} onClick={() => setOpen(true)}><Search size={15} /></button>
            <div className="hidden sm:block">
              <LanguageSwitch
                locale={locale}
                label={copy("lang.label")}
                onChange={(next) => void setLocale(next)}
              />
            </div>
            <div className="relative" ref={notesRef}>
              <button
                type="button"
                className="icon-btn relative grid"
                aria-label={copy("ui.notices")}
                onClick={() => setNotes((value) => !value)}
              >
                <Bell size={16} />
                {unread > 0 && <span className="badge absolute -right-1 -top-1">{unread}</span>}
              </button>
              {notes && (
                <div className="notice-pop glass pop-in">
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--line)] px-2 pb-2">
                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                      {tx("Notifications")} {unread > 0 ? `(${unread})` : ""}
                    </span>
                    <div className="flex items-center gap-2">
                      {unread > 0 && (
                        <button
                          type="button"
                          className="text-xs font-semibold text-[var(--primary)] hover:underline"
                          onClick={async () => {
                            try {
                              const res = await fetch("/api/notices", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                credentials: "same-origin",
                                cache: "no-store",
                                body: JSON.stringify({ action: "markAllRead" }),
                              });
                              const json = await res.json().catch(() => null);
                              if (json?.ok && json.snapshot) setData(json.snapshot);
                            } catch {
                              // ignore transient error
                            }
                          }}
                        >
                          {tx("Mark all read")}
                        </button>
                      )}
                      <Link
                        href={user.role === "super_admin" ? "/app/platform/notifications" : "/app/notifications"}
                        className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                        onClick={() => setNotes(false)}
                      >
                        {tx("View all")}
                      </Link>
                    </div>
                  </div>
                  {mine.length === 0 && <p className="px-2 py-3 text-sm text-[var(--muted)]">{copy("ui.noticesEmpty")}</p>}
                  {mine.slice(0, 6).map((notice) => (
                    <button
                      key={notice.id}
                      type="button"
                      className="row-link mb-1 w-full text-left text-sm"
                      onClick={async () => {
                        setNotes(false);
                        const notificationsBase = user.role === "super_admin" ? "/app/platform/notifications" : "/app/notifications";
                        if (!notice.read) {
                          try {
                            const res = await fetch("/api/notices", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              credentials: "same-origin",
                              cache: "no-store",
                              body: JSON.stringify({ action: "markRead", noticeId: notice.id, read: true }),
                            });
                            const json = await res.json().catch(() => null);
                            if (json?.ok && json.snapshot) setData(json.snapshot);
                          } catch {
                            // still open full notifications page
                          }
                        }
                        router.push(`${notificationsBase}?notice=${encodeURIComponent(notice.id)}`);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 font-semibold">
                          {!notice.read && <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />}
                          <span className="truncate">{notice.title}</span>
                        </span>
                        <span className="mt-1 line-clamp-2 block text-xs text-[var(--muted)]">{notice.body}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {user.role !== "super_admin" && hasPlanFeature("messaging_invites") && (
              <Link href="/app/messages" className="icon-btn relative hidden sm:grid" aria-label={copy("app.messages")}>
                <Mail size={16} />
                {unreadMail > 0 && <span className="badge absolute -right-1 -top-1">{unreadMail}</span>}
              </Link>
            )}
            {(user.role === "super_admin" || hasPlanFeature("ai_autopilot")) && (
              <button
                type="button"
                className="btn ghost slim relative h-[2.15rem] w-[2.15rem] !rounded-full !p-0 sm:h-auto sm:w-auto sm:!px-3 sm:!py-1.5"
                onClick={() => setAssist((value) => !value)}
                aria-expanded={assist}
                aria-label="THA Assistant"
                title={
                  user.role !== "super_admin" && data.tenant.settings?.whiteLabel?.hidePlatformBranding
                    ? `Open ${orgName} THA Assistant (Alt+A)`
                    : "Open THA Assistant (Alt+A)"
                }
              >
                <Sparkles size={15} className="text-[var(--primary)]" />
                <span className="hidden sm:inline font-semibold">
                  {user.role !== "super_admin" && data.tenant.settings?.whiteLabel?.hidePlatformBranding
                    ? `${orgName} THA Assistant`
                    : "THA Assistant"}
                </span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn hidden min-[400px]:grid"
              aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={mode === "dark" ? tx("Light") : tx("Dark")}
              onClick={() => void setMode(mode === "dark" ? "light" : "dark")}
            >{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
            <div className="relative" ref={accountRef}>
              <button type="button" className={user.role === "super_admin" ? "who-btn" : "avatar-btn"} aria-label="Account" aria-expanded={accountOpen} onClick={() => setAccountOpen((value) => !value)}>
                {user.role === "super_admin" ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/brand/techhubafrica-icon.jpg?v=4"
                      alt="TechHub Africa"
                      className="h-9 w-9 shrink-0 rounded-full border border-[var(--line)] bg-white object-contain p-0.5 shadow-xs"
                    />
                    <span className="who-copy">
                      <b>{platformDuty || tx("Super Administrator")}</b>
                      <small>{user.displayName}</small>
                    </span>
                    <ChevronDown size={14} />
                  </>
                ) : (
                  <>
                    {user.role === "institution_admin" || (!account?.avatarDataUrl && !myPerson?.avatarDataUrl) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        key={orgLogo || "default-org-logo-hdr"}
                        src={orgLogo || "/brand/techhubafrica-icon.jpg?v=4"}
                        alt={orgName}
                        className="h-[34px] w-[34px] shrink-0 rounded-full border border-[var(--line)] bg-white object-contain p-0.5 shadow-xs"
                      />
                    ) : (
                      <Face
                        name={user.displayName}
                        src={account?.avatarDataUrl || myPerson?.avatarDataUrl}
                        sex={myPerson?.sex ?? account?.sex}
                        size={34}
                      />
                    )}
                    <i className="presence" />
                  </>
                )}
              </button>
              {accountOpen && (
                <div className="account-menu">
                  <p className="text-sm font-semibold">{user.displayName}</p>
                  {user.role === "super_admin" && platformDuty && (
                    <p className="text-xs text-[var(--muted)]">{platformDuty}</p>
                  )}
                  {myPlacement && myPlacement.levels.length > 0 && (
                    <div className="mt-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-2.5 py-2 text-[0.7rem]">
                      <span className="flex items-center gap-1 font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                        <MapPin size={11} className="text-[var(--primary)]" /> Your Placement
                      </span>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {myPlacement.levels.map((lvl) => (
                          <span
                            key={`${lvl.kind}-${lvl.name}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[0.68rem]"
                          >
                            <span className="text-[var(--muted)]">{lvl.label}:</span>
                            <strong className="font-semibold text-[var(--ink)]">{lvl.name}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {portal && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-2.5 py-1.5">
                      <span className="truncate text-[0.68rem] text-[var(--muted)]" title={portal}>{portal}</span>
                      <button
                        type="button"
                        className="inline-flex shrink-0 items-center gap-1 text-[0.68rem] font-semibold text-[var(--primary)] hover:underline"
                        onClick={async () => {
                          await navigator.clipboard.writeText(`${window.location.origin}${portal}`);
                          setCopiedPortal(true);
                          window.setTimeout(() => setCopiedPortal(false), 1800);
                        }}
                      >
                        {copiedPortal ? <Check size={11} /> : <Copy size={11} />}
                        {copiedPortal ? tx("Copied") : tx("Copy link")}
                      </button>
                    </div>
                  )}
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-2.5 py-1.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--muted)]">
                      <Shield size={12} className={account?.mfaEnabled ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
                      2FA {account?.mfaEnabled ? "On" : "Off"}
                    </span>
                    <Link
                      href={user.role === "super_admin" ? "/app/platform/configuration#authenticator" : "/app/settings?tab=security"}
                      className="font-semibold text-[var(--primary)] hover:underline"
                      onClick={() => setAccountOpen(false)}
                    >
                      {account?.mfaEnabled ? "Manage" : "Enable"}
                    </Link>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <LanguageSwitch
                      locale={locale}
                      label={copy("lang.label")}
                      onChange={(next) => void setLocale(next)}
                    />
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={() => void setMode(mode === "dark" ? "light" : "dark")}
                    >
                      {mode === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                      {mode === "dark" ? tx("Light") : tx("Dark")}
                    </button>
                    <Link href={user.role === "super_admin" ? "/app/platform/configuration" : "/app/settings"} className="btn ghost slim" onClick={() => setAccountOpen(false)}><Settings size={14} /> {tx("Settings")}</Link>
                  </div>
                  <button
                    type="button"
                    className="btn ghost slim mt-2 w-full"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                  >
                    <LogOut size={14} /> {signingOut ? "Signing out..." : copy("app.signout")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {user.role !== "super_admin" && selectedYear !== currentYear && (
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 border-b border-amber-500/25 bg-[color-mix(in_oklab,#F59E0B_10%,var(--surface))] px-4 py-2 text-xs md:px-8"
            role="status"
          >
            <div className="flex min-w-0 items-center gap-2">
              <CalendarDays size={15} className="shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="text-[var(--ink)]">
                {selectedYear === "all" ? (
                  <>Viewing <strong>All Years</strong> combined activity, exits, and reports for <strong>{orgName}</strong>.</>
                ) : (
                  <>Viewing <strong>{selectedYear}</strong> historical activity, employee exits, and reports for <strong>{orgName}</strong>.</>
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/app/reports?tab=history"
                className="rounded-lg border border-amber-500/35 bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--ink)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
              >
                Open Annual History Report
              </Link>
              <button
                type="button"
                className="rounded-lg bg-[var(--primary)] px-2.5 py-1 font-semibold text-white transition hover:opacity-90"
                onClick={() => setSelectedYear(currentYear)}
              >
                Return to {currentYear} (Current)
              </button>
            </div>
          </div>
        )}
        {user.impersonation && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/35 px-4 py-2.5 text-xs text-white md:px-8"
            style={{ background: "linear-gradient(90deg, #9A3412, #D97706)" }}
            role="status"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/15">
                <KeyRound size={15} />
              </span>
              <div className="min-w-0">
                <p className="font-bold">
                  Assisted Support Mode · Signed in as {user.displayName} ({pack.roleTitles[user.role] || user.role.replaceAll("_", " ")})
                </p>
                <p className="text-[0.72rem] text-white/85">
                  Operator: {user.impersonation.adminDisplayName} · Case {user.impersonation.ticketId.toUpperCase()}
                  {impersonationLeft ? ` · Time left: ${impersonationLeft}` : ""} · Every change is recorded in the audit log.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/app/support?ticket=${user.impersonation.ticketId}`}
                className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 font-semibold text-white transition hover:bg-white/20"
              >
                View Ticket
              </Link>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-bold text-amber-900 shadow-sm transition hover:bg-amber-50"
                disabled={exitingAssist}
                onClick={() => setExitModalOpen(true)}
              >
                <LogOut size={13} /> End Session &amp; Return to Platform Admin
              </button>
            </div>
          </div>
        )}

        {pendingAccessTickets.length > 0 && (
          <div className="space-y-2 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_7%,var(--surface))] px-4 py-3 md:px-8">
            {pendingAccessTickets.map((ticket) => {
              const req = ticket.accessRequest!;
              const busy = accessBusyId === ticket.id;
              return (
                <div key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--surface)] px-4 py-3 shadow-sm">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--primary)]/12 text-[var(--primary)]">
                      <ShieldAlert size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--ink)]">
                        Platform Support is requesting temporary access to your account ({req.durationMinutes} min)
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        <strong className="text-[var(--ink)]">{req.requestedByAdminName}</strong> asked to log in to help with{" "}
                        <strong className="text-[var(--ink)]">“{ticket.subject}”</strong>: {req.reason}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      className="btn slim !rounded-xl"
                      onClick={async () => {
                        setAccessBusyId(ticket.id);
                        setShellError("");
                        const res = await respondSupportAccessAction({ ticketId: ticket.id, decision: "approved" });
                        setAccessBusyId(null);
                        if (res.ok && res.snapshot) setData(res.snapshot);
                        else if (!res.ok) setShellError(res.error ?? "Could not approve access request.");
                      }}
                    >
                      <CheckCircle2 size={14} /> {busy ? "Saving…" : "Approve Access"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      className="btn ghost slim !rounded-xl"
                      onClick={async () => {
                        setAccessBusyId(ticket.id);
                        setShellError("");
                        const res = await respondSupportAccessAction({ ticketId: ticket.id, decision: "declined" });
                        setAccessBusyId(null);
                        if (res.ok && res.snapshot) setData(res.snapshot);
                        else if (!res.ok) setShellError(res.error ?? "Could not decline access request.");
                      }}
                    >
                      Decline
                    </button>
                    <Link href={`/app/support?ticket=${ticket.id}`} className="text-xs font-semibold text-[var(--primary)] hover:underline">
                      Open Chat →
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {cfg.maintenanceMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--warning)]/30 bg-[color-mix(in_oklab,var(--warning)_14%,var(--surface))] px-4 py-2 text-xs font-medium text-[var(--ink)] md:px-8" role="status">
            <span className="inline-flex items-center gap-2">
              <Wrench size={14} className="shrink-0 text-[var(--warning)]" />
              <strong>Scheduled Maintenance Mode Active:</strong>{" "}
              <span>{cfg.maintenanceNote || "Platform maintenance is currently underway."}</span>
            </span>
            {user.role === "super_admin" && (
              <Link href="/app/platform/configuration" className="font-bold text-[var(--primary)] hover:underline">
                Manage in Settings →
              </Link>
            )}
          </div>
        )}

        {activeAnnouncements.length > 0 && (
          <div className="space-y-2 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-4 py-2.5 md:px-8">
            {activeAnnouncements.map((ann) => {
              const toneColor =
                ann.severity === "critical"
                  ? "var(--danger)"
                  : ann.severity === "warning"
                    ? "var(--warning)"
                    : ann.severity === "success"
                      ? "var(--success)"
                      : "var(--primary)";
              const Icon =
                ann.severity === "critical" || ann.severity === "warning"
                  ? AlertTriangle
                  : ann.severity === "success"
                    ? CheckCircle2
                    : Megaphone;
              return (
                <div
                  key={ann.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs shadow-sm"
                  style={{
                    borderColor: `color-mix(in oklab, ${toneColor} 32%, var(--line))`,
                    background: `color-mix(in oklab, ${toneColor} 9%, var(--surface))`,
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <span
                      className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg"
                      style={{
                        background: `color-mix(in oklab, ${toneColor} 16%, transparent)`,
                        color: toneColor,
                      }}
                    >
                      <Icon size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--ink)]">{ann.title}</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider"
                          style={{
                            background: `color-mix(in oklab, ${toneColor} 16%, transparent)`,
                            color: toneColor,
                          }}
                        >
                          {ann.severity === "info" ? "Announcement" : ann.severity}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[var(--muted)]">{ann.body}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {ann.body.length > 130 && (
                      <button
                        type="button"
                        className="font-semibold text-[var(--primary)] hover:underline"
                        onClick={() => setOpenAnnouncement(ann)}
                      >
                        Read more
                      </button>
                    )}
                    {ann.ctaLabel && ann.ctaHref && (
                      <Link
                        href={ann.ctaHref}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold text-white"
                        style={{ background: toneColor }}
                      >
                        {ann.ctaLabel} <ExternalLink size={11} />
                      </Link>
                    )}
                    {ann.dismissible !== false && (
                      <button
                        type="button"
                        aria-label={`Dismiss announcement ${ann.title}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]"
                        onClick={async () => {
                          const res = await acknowledgeAnnouncementAction(ann.id);
                          if (res.ok && res.snapshot) setData(res.snapshot);
                        }}
                      >
                        <X size={12} /> Dismiss
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="page-enter px-4 py-6 md:px-8">
          {shellError && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">
              <span>{shellError}</span>
              <button type="button" onClick={() => setShellError("")} aria-label="Dismiss error"><X size={14} /></button>
            </div>
          )}
          <ProfileHost>
            {(() => {
              // Enforce route-level RBAC centrally so direct URL navigation cannot bypass sidebar permissions
              if (user.role !== "super_admin") {
                const routeItem = GROUPS.flatMap((g) => g.items).find(
                  (item) => item.href !== "/app" && (path === item.href || path.startsWith(`${item.href}/`)),
                );
                const auditBlocked = (path === "/app/audit" || path.startsWith("/app/audit/")) && !can(user.role, "audit.view");
                if ((routeItem && !allowed(user.role, routeItem)) || auditBlocked) {
                  return (
                    <section className="mx-auto max-w-xl rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-7 text-center shadow-lg sm:p-10">
                      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--danger)_14%,var(--surface))] text-[var(--danger)]">
                        <Lock size={24} />
                      </div>
                      <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-[var(--danger)]">
                        Access Restricted
                      </p>
                      <h1 className="display mt-2 text-2xl">You do not have permission to view this page</h1>
                      <p className="mx-auto mt-2.5 max-w-md text-sm text-[var(--muted)]">
                        Your current workspace role ({user.role.replaceAll("_", " ")}) does not include access to this module.
                      </p>
                      <div className="mt-6 flex justify-center">
                        <Link href="/app" className="btn">
                          Return to Dashboard
                        </Link>
                      </div>
                    </section>
                  );
                }
              }
              const requiredEnt = user.role !== "super_admin" && path !== "/app/white-label" ? requiredEntitlementForPath(path) : null;
              if (requiredEnt && !hasPlanFeature(requiredEnt.key)) {
                return (
                  <section className="mx-auto max-w-2xl rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-7 text-center shadow-lg sm:p-10">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]">
                      <Lock size={26} />
                    </div>
                    <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
                      Plan Upgrade Required · Current Plan: {activePlan.name}
                    </p>
                    <h1 className="display mt-2 text-2xl sm:text-3xl">{requiredEnt.label}</h1>
                    <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-[var(--muted)]">
                      {requiredEnt.description} This capability is not enabled on your institution&apos;s{" "}
                      <strong className="text-[var(--ink)]">{activePlan.name}</strong> plan ({activePlan.seats.toLocaleString()} seats).
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                      {activePlan.entitlements.map((k) => {
                        const def = ALL_PLAN_ENTITLEMENTS.find((e) => e.key === k);
                        if (!def) return null;
                        return (
                          <span key={k} className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[0.7rem] font-semibold text-[var(--muted)]">
                            ✓ {def.shortLabel}
                          </span>
                        );
                      })}
                    </div>
                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                      <Link href="/app/billing" className="btn">
                        <CreditCard size={15} /> View Plans &amp; Upgrade
                      </Link>
                      <Link href="/app" className="btn ghost">
                        Return to Dashboard
                      </Link>
                    </div>
                  </section>
                );
              }
              return children;
            })()}
          </ProfileHost>
        </div>
        {assist && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22 }}
            className={`fixed inset-x-2 bottom-2 z-50 flex max-h-[85dvh] flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[0_24px_70px_-16px_rgba(15,23,42,0.38)] sm:inset-x-auto sm:bottom-5 sm:right-5 sm:rounded-3xl ${
              assistExpanded ? "sm:w-[44rem]" : "sm:w-[27.5rem]"
            }`}
          >
            <AssistantPanel
              kicker={
                user.role === "super_admin"
                  ? "Control Plane · THA Assistant"
                  : data.tenant.settings?.whiteLabel?.hidePlatformBranding
                    ? `${orgName} · THA Assistant`
                    : "Workforce Development & Continuity"
              }
              contextBadge={aiContextLabel}
              scopeBadge={
                user.role === "super_admin"
                  ? "Control Plane Only · Client employee data isolated"
                  : `Locked to ${orgName} · Confidential to your scope`
              }
              userName={user.displayName}
              title="THA Assistant"
              hint={
                user.role === "super_admin"
                  ? "Chat naturally like ChatGPT or ask for an executive briefing, organisation details, renewal risks, support cases, or security status."
                  : "Chat naturally like ChatGPT or ask about your team, succession gaps, random selector, leave cover, KPIs, or workspace setup."
              }
              prompts={aiPrompts}
              kick={assistKick}
              reply={assistReply}
              expanded={assistExpanded}
              onToggleExpand={() => setAssistExpanded((v) => !v)}
              onClose={() => {
                setAssist(false);
                setAssistKick(undefined);
              }}
            />
          </motion.div>
        )}
      </div>
      {activeNotice && (
        <NoticeModal
          notice={activeNotice}
          showHref={user.role !== "super_admin"}
          onClose={() => setActiveNoticeId(null)}
          onToggleRead={async (read) => {
            const res = await fetch("/api/notices", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              cache: "no-store",
              body: JSON.stringify({ action: "markRead", noticeId: activeNotice.id, read }),
            });
            const json = await res.json().catch(() => null);
            if (json?.ok && json.snapshot) setData(json.snapshot);
          }}
          onDelete={async () => {
            const id = activeNotice.id;
            setActiveNoticeId(null);
            const res = await fetch("/api/notices", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              cache: "no-store",
              body: JSON.stringify({ action: "delete", ids: [id] }),
            });
            const json = await res.json().catch(() => null);
            if (json?.ok && json.snapshot) setData(json.snapshot);
          }}
        />
      )}
      {exitModalOpen && user.impersonation && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onClick={() => !exitingAssist && setExitModalOpen(false)}>
          <div className="glass pop-in w-full max-w-md space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">End Assisted Support Session</h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Return to your Platform Admin console and notify {user.displayName} that you have exited their account.
                </p>
              </div>
              <button type="button" className="icon-btn grid" onClick={() => setExitModalOpen(false)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <label className="field-label">
              Summary of what you fixed (optional — posted to support thread)
              <textarea
                rows={3}
                className="field text-sm"
                placeholder="e.g., Added the missing branch unit and configured the leave approval chain."
                value={exitNote}
                onChange={(e) => setExitNote(e.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn ghost slim" disabled={exitingAssist} onClick={() => setExitModalOpen(false)}>
                Keep Working
              </button>
              <button
                type="button"
                className="btn slim"
                disabled={exitingAssist}
                onClick={async () => {
                  setExitingAssist(true);
                  const res = await exitSupportAccessAction(exitNote);
                  setExitingAssist(false);
                  if (res.ok) {
                    setExitModalOpen(false);
                    router.push(res.redirectTo);
                    router.refresh();
                  } else if (!res.ok) {
                    setShellError(res.error ?? "Could not exit assisted support session.");
                  }
                }}
              >
                <LogOut size={14} /> {exitingAssist ? "Returning…" : "End Session & Return"}
              </button>
            </div>
          </div>
        </div>
      )}
      {openAnnouncement && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onClick={() => setOpenAnnouncement(null)}>
          <div className="glass pop-in w-full max-w-lg space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info size={18} className="text-[var(--primary)]" />
                <h2 className="text-base font-bold text-[var(--ink)]">{openAnnouncement.title}</h2>
              </div>
              <button type="button" className="icon-btn grid" onClick={() => setOpenAnnouncement(null)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]">{openAnnouncement.body}</p>
            <p className="text-xs text-[var(--muted)]">
              Published by {openAnnouncement.createdBy}
              {openAnnouncement.publishedAt ? ` · ${new Date(openAnnouncement.publishedAt).toLocaleString()}` : ""}
            </p>
            <div className="flex justify-end gap-2">
              {openAnnouncement.ctaLabel && openAnnouncement.ctaHref && (
                <Link href={openAnnouncement.ctaHref} className="btn slim" onClick={() => setOpenAnnouncement(null)}>
                  {openAnnouncement.ctaLabel} <ExternalLink size={13} />
                </Link>
              )}
              {openAnnouncement.dismissible !== false && (
                <button
                  type="button"
                  className="btn ghost slim"
                  onClick={async () => {
                    const id = openAnnouncement.id;
                    setOpenAnnouncement(null);
                    const res = await acknowledgeAnnouncementAction(id);
                    if (res.ok && res.snapshot) setData(res.snapshot);
                  }}
                >
                  Acknowledge &amp; Dismiss
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-start bg-black/50 px-4 pt-16 backdrop-blur-md sm:pt-24" onClick={() => setOpen(false)}>
          <div className="pop-in mx-auto w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-4 py-3.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]">
                <Search size={16} />
              </span>
              <input
                autoFocus
                className="w-full bg-transparent text-sm font-medium text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
                placeholder={user.role === "super_admin" ? "Search organisations, accounts, plans, settings…" : "Search people, leave, succession, modules…"}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Command palette"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="icon-btn grid h-7 w-7"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
              <kbd className="hidden rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-[0.66rem] font-bold text-[var(--muted)] sm:inline-block">
                ESC
              </kbd>
            </div>
            <div className="max-h-80 space-y-1 overflow-auto p-3">
              <p className="px-2.5 pb-1 text-[0.66rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                {query ? `Results (${hits.length})` : "Quick Navigation"}
              </p>
              {hits.map((hit) => (
                <Link
                  key={hit.label + hit.href}
                  href={hit.href}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] hover:text-[var(--primary)]"
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <span className="truncate">{hit.label}</span>
                  <span className="text-xs text-[var(--muted)]">↵</span>
                </Link>
              ))}
              {query && hits.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-[var(--muted)]">
                  No matches found for &ldquo;{query}&rdquo;.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
