"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useScroll, useSpring } from "framer-motion";
import {
  Award, BarChart3, Bell, BookOpen, Briefcase, Building2, CalendarDays, Check, ClipboardCheck, Copy, FileBarChart2, FileText, Flag, Gauge, GitBranch, GraduationCap, HeartPulse,
  ChevronDown, CreditCard, Inbox, LayoutDashboard, Library, LifeBuoy, LogOut, Mail, Menu, MessageSquare, Moon, Network, Palette, PanelLeft, Route, Scale, ScrollText, Search, Settings, Shield, SlidersHorizontal, Sparkles, Sun, Users, Workflow,
} from "lucide-react";
import { AssistantPanel } from "@/components/assistant/panel";
import { ProfileHost } from "@/components/workspace/person-sheet";
import { ShieldMark } from "@/components/marketing/chrome";
import { initials } from "@/components/workspace/console";
import { answerAssistantQuery, getAssistantContextLabel, getContextualPrompts } from "@/lib/ai-engine";
import { deleteEntryAction, logoutAction, markNoticeReadAction, markNoticesReadAction, savePrefsAction } from "@/lib/actions";
import { syncWorkspaceSnapshotAction } from "@/lib/suite-actions";
import { NoticeModal } from "@/components/workspace/bulk-bar";
import type { Notice } from "@/lib/types";
import { can, type Permission } from "@/lib/permissions";
import { PLATFORM_LABEL } from "@/lib/suite";
import { fullName, peopleInScope } from "@/lib/scope";
import { LanguageSwitch } from "@/components/language-switch";
import { Face } from "@/components/workspace/console";
import { useWorkspace } from "@/components/workspace/state";

type Item = { href: string; key: string; perm?: Permission; also?: Permission };

const ICONS: Record<string, typeof LayoutDashboard> = {
  "mod.dashboard": LayoutDashboard,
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
  "plat.network": Network,
  "plat.plans": CreditCard,
  "plat.support": LifeBuoy,
  "plat.usage": Gauge,
  "plat.reports": FileBarChart2,
  "plat.staff": Users,
  "plat.config": SlidersHorizontal,
  "plat.audit": ScrollText,
  "app.inbox": Inbox,
  "app.leave": CalendarDays,
  "app.okr": Flag,
  "app.analytics": BarChart3,
  "app.calibration": Scale,
  "app.wellbeing": HeartPulse,
  "app.invites": Mail,
  "app.messages": MessageSquare,
  "app.brand": Palette,
  "app.governance": ScrollText,
  "app.admin": FileText,
};

const GROUPS: { label: string; items: Item[] }[] = [
  { label: "nav.suite", items: [
    { href: "/app", key: "mod.dashboard" },
    { href: "/app/organisation", key: "mod.organisation" },
    { href: "/app/org", key: "mod.structure", perm: "org.manage", also: "people.view" },
    { href: "/app/people", key: "mod.employees", perm: "people.view" },
    { href: "/app/positions", key: "mod.positions", perm: "succession.view" },
    { href: "/app/competencies", key: "mod.competency", perm: "succession.view" },
    { href: "/app/succession", key: "mod.succession" },
    { href: "/app/talent", key: "mod.talent", perm: "people.view" },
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
    { href: "/app/leave", key: "app.leave", perm: "leave.request", also: "audit.view" },
    { href: "/app/invites", key: "app.invites", perm: "invites.manage", also: "people.edit" },
    { href: "/app/messages", key: "app.messages", perm: "messages.use" },
    { href: "/app/inbox", key: "app.inbox", perm: "ai.review" },
    { href: "/app/analytics", key: "app.analytics", perm: "insights.view" },
    { href: "/app/calibration", key: "app.calibration", perm: "calibration.view" },
    { href: "/app/okr", key: "app.okr", perm: "kpi.view" },
    { href: "/app/wellbeing", key: "app.wellbeing" },
    { href: "/app/governance", key: "app.governance", perm: "governance.view" },
    { href: "/app/brand", key: "app.brand", perm: "brand.edit" },
    { href: "/app/admin", key: "app.admin", perm: "people.edit" },
  ]},
];

const PLATFORM: { label: string; items: Item[] }[] = [
  { label: "plat.operate", items: [
    { href: "/app/platform", key: "plat.home" },
    { href: "/app/platform/organisations", key: "plat.orgs" },
    { href: "/app/platform/network", key: "plat.network" },
    { href: "/app/platform/subscriptions", key: "plat.plans" },
    { href: "/app/platform/support", key: "plat.support" },
  ]},
  { label: "plat.system", items: [
    { href: "/app/platform/usage", key: "plat.usage" },
    { href: "/app/platform/reports", key: "plat.reports" },
    { href: "/app/platform/audit", key: "plat.audit" },
    { href: "/app/platform/staff", key: "plat.staff" },
    { href: "/app/platform/configuration", key: "plat.config" },
  ]},
];

function allowed(role: Parameters<typeof can>[0], item: Item) {
  if (!item.perm) return true;
  if (can(role, item.perm)) return true;
  if (item.also && can(role, item.also)) return true;
  return false;
}

export function Shell({ children }: { children: ReactNode }) {
  const { data, setData, user, t, copy, tx, locale, setLocale, orgName, orgLogo, pack } = useWorkspace();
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
  const [assistKick, setAssistKick] = useState<string | undefined>();
  const [accountOpen, setAccountOpen] = useState(false);
  const [copiedPortal, setCopiedPortal] = useState(false);
  const [railClock, setRailClock] = useState("");
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  const [query, setQuery] = useState("");
  const mode = data.prefs[user.id]?.mode ?? (user.role !== "super_admin" ? data.tenant.brand.defaultMode : undefined) ?? "light";
  const mine = data.notices.filter((notice) => notice.userId === user.id);
  const activeNotice: Notice | undefined = activeNoticeId ? mine.find((n) => n.id === activeNoticeId) : undefined;
  const unread = mine.filter((notice) => !notice.read).length;
  const unreadMail = (data.messages ?? []).filter((message) => message.toUserId === user.id && !message.read).length;
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;
  const myTickets = user.role === "super_admin"
    ? data.tickets
    : data.tickets.filter((ticket) => ticket.orgId === primaryOrgId || ticket.createdByUserId === user.id);
  const unreadSupportReplies = myTickets.reduce((count, ticket) => {
    const incomingRole = user.role === "super_admin" ? "user" : "platform_admin";
    return count + (ticket.messages ?? []).filter((m) => m.senderRole === incomingRole && !m.read).length;
  }, 0);
  const people = peopleInScope(data, user);
  const source = user.role === "super_admin" ? PLATFORM : GROUPS;
  const nav = source.map((group) => ({ ...group, items: group.items.filter((item) => allowed(user.role, item)) })).filter((group) => group.items.length);
  const account = data.users.find((row) => row.id === user.id);
  const platformDuty = account?.platformRole ? PLATFORM_LABEL[account.platformRole] : "";
  const openTickets = data.tickets.filter((ticket) => ticket.status !== "closed").length;
  const pendingAiCount = can(user.role, "ai.review") ? data.ai.filter((item) => item.status === "pending").length : 0;
  const homeHref = user.role === "super_admin" ? "/app/platform" : "/app";
  const portal = account?.portalCode ? `/portal/${account.portalCode}` : "";
  const aiContextLabel = getAssistantContextLabel(path, user.role);
  const aiPrompts = useMemo(() => getContextualPrompts(user, path), [path, user]);

  function assistReply(question: string) {
    return answerAssistantQuery(data, user, question, path, {
      kpi: t("kpi"),
      leave: t("leave"),
      successor: t("successor"),
      employees: t("employees"),
    });
  }

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const pages = nav.flatMap((group) => group.items.map((item) => ({ href: item.href, label: copy(item.key) })));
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
  }, [path]);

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
    const sync = () => {
      if (document.visibilityState !== "visible") return;
      void syncWorkspaceSnapshotAction()
        .then((res) => {
          if (res.ok && res.snapshot) setData(res.snapshot);
        })
        .catch(() => undefined);
    };
    const interval = window.setInterval(sync, 7000);
    window.addEventListener("focus", sync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
    };
  }, [setData]);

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

  return (
    <div className={`${collapsed ? "app-frame is-collapsed" : "app-frame"}${user.role === "super_admin" ? " is-platform" : ""}`}>
      {menu && <button type="button" className="nav-scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
      <aside className={menu ? "rail open" : "rail"}>
        <div className="brand-row">
          <Link href={homeHref} className="brand-lockup min-w-0">
            {user.role === "super_admin" ? (
              <ShieldMark className="h-9 w-9 shrink-0 drop-shadow-[0_4px_12px_rgba(215,105,9,0.45)]" />
            ) : orgLogo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={orgLogo} alt={orgName} className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/20" />
            ) : (
              <span
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold text-white ring-1 ring-white/20"
                style={{ background: "var(--primary)" }}
              >
                {initials(orgName)}
              </span>
            )}
            <span className="min-w-0">
              <span className="display block truncate text-[1.22rem] leading-tight tracking-tight" style={{ color: "var(--rail-ink)" }}>
                {user.role === "super_admin" ? "Aegis" : orgName}
              </span>
              <small className="brand-sub block truncate">
                {user.role === "super_admin" ? tx("Succession. Performance. Leave.") : data.tenant.sectorLabel}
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
            <PanelLeft size={16} />
          </button>
        </div>
        {user.role === "super_admin" && (
          <p className="rail-section-label mt-1">{tx("Platform Console")}</p>
        )}
        <nav className="mt-2 block flex-1 space-y-3 overflow-auto">
          {nav.map((group) => (
            <div key={group.label}>
              {user.role !== "super_admin" && <p className="rail-section-label hidden md:block">{copy(group.label)}</p>}
              {group.items.map((item) => {
                const on = path === item.href;
                const Icon = ICONS[item.key] ?? Sparkles;
                return (
                  <Link key={item.href} href={item.href} className={on ? "nav-link on" : "nav-link"} onClick={() => setMenu(false)}>
                    {on && (
                      <motion.span
                        layoutId="rail-active-pill"
                        className="nav-link-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      />
                    )}
                    <Icon size={16} className="shrink-0" />
                    <span className="truncate">{copy(item.key)}</span>
                    {item.key === "app.messages" && unreadMail > 0 && <span className="badge ml-auto">{unreadMail}</span>}
                    {item.key === "mod.support" && unreadSupportReplies > 0 && <span className="badge ml-auto">{unreadSupportReplies}</span>}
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
              <button type="button" className="nav-link mt-2 w-full" onClick={async () => { const res = await logoutAction(); router.push(res?.redirectTo || "/admin"); router.refresh(); }}>
                <LogOut size={16} />
                <span>{copy("app.signout")}</span>
              </button>
              <div className="rail-version">
                <span>Aegis</span>
                <span>v1.0.0</span>
              </div>
            </>
          ) : (
            <>
              <div className="account-chip mt-2.5 px-1">
                <Face name={user.displayName} src={account?.avatarDataUrl || data.people.find((person) => person.id === user.personId)?.avatarDataUrl} size={32} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{user.displayName}</p>
                  <p className="role truncate">{platformDuty || pack.roleTitles[user.role] || user.role.replaceAll("_", " ")} · {orgName}</p>
                </div>
              </div>
              <div className="rail-version">
                <span>Aegis</span>
                <span>v1.0.0</span>
              </div>
            </>
          )}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="workspace-bar flex items-center gap-2 px-3 py-3 md:gap-3 md:px-5">
          <motion.div className="nav-progress" style={{ scaleX }} />
          <button type="button" className="icon-btn grid md:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={16} /></button>
          <button type="button" className="icon-btn mobile-only" aria-label={copy("ui.search")} onClick={() => setOpen(true)}><Search size={16} /></button>
          {user.role !== "super_admin" && (
            <Link href="/app" className="hidden items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold lg:inline-flex">
              {orgLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={orgLogo} alt={orgName} className="h-5 w-5 rounded-md object-cover" />
              ) : (
                <span className="grid h-5 w-5 place-items-center rounded-md text-[0.6rem] font-bold text-white" style={{ background: "var(--primary)" }}>{initials(orgName)}</span>
              )}
              <span className="max-w-[10rem] truncate">{orgName}</span>
            </Link>
          )}
          <button className="command-btn" onClick={() => setOpen(true)}>
            <Search size={15} />
            <span className="truncate">{user.role === "super_admin" ? tx("Search organisations, features...") : tx("Search...")}</span>
            <kbd>Ctrl + K</kbd>
          </button>
          <div className="bar-tools ml-auto flex items-center gap-1">
            <LanguageSwitch
              locale={locale}
              label={copy("lang.label")}
              onChange={(next) => void setLocale(next)}
            />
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
                            const result = await markNoticesReadAction();
                            if (result.snapshot) setData(result.snapshot);
                          }}
                        >
                          {tx("Mark all read")}
                        </button>
                      )}
                      {user.role !== "super_admin" && (
                        <Link
                          href="/app/notifications"
                          className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                          onClick={() => setNotes(false)}
                        >
                          {tx("View all")}
                        </Link>
                      )}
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
                        if (!notice.read) {
                          const result = await markNoticeReadAction(notice.id, true);
                          if (result.snapshot) setData(result.snapshot);
                        }
                        if (notice.href && (notice.href.startsWith("/app/platform/support") || notice.href.startsWith("/app/support"))) {
                          router.push(notice.href);
                          return;
                        }
                        setActiveNoticeId(notice.id);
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
            {user.role !== "super_admin" && (
              <Link href="/app/messages" className="icon-btn relative grid" aria-label={copy("app.messages")}>
                <Mail size={16} />
                {unreadMail > 0 && <span className="badge absolute -right-1 -top-1">{unreadMail}</span>}
              </Link>
            )}
            <button
              type="button"
              className="btn ghost slim relative !rounded-full !px-3"
              onClick={() => setAssist((value) => !value)}
              aria-expanded={assist}
              aria-label={copy("ui.assistant")}
              title="Open Aegis AI Assistant (Alt+A)"
            >
              <Sparkles size={15} className="text-[var(--primary)]" />
              <span className="hidden sm:inline font-semibold">Aegis AI</span>
              {pendingAiCount > 0 && <span className="badge absolute -right-1 -top-1">{pendingAiCount}</span>}
            </button>
            <button
              type="button"
              className="icon-btn grid"
              aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={mode === "dark" ? tx("Light") : tx("Dark")}
              onClick={async () => {
                const result = await savePrefsAction({ mode: mode === "dark" ? "light" : "dark" });
                if (result.snapshot) setData(result.snapshot);
              }}
            >{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
            <div className="relative" ref={accountRef}>
              <button type="button" className={user.role === "super_admin" ? "who-btn" : "avatar-btn"} aria-label="Account" aria-expanded={accountOpen} onClick={() => setAccountOpen((value) => !value)}>
                {user.role === "super_admin" ? (
                  <>
                    <span className="who-mark" style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}>SA</span>
                    <span className="who-copy">
                      <b>{platformDuty || tx("Super Administrator")}</b>
                      <small>{user.displayName}</small>
                    </span>
                    <ChevronDown size={14} />
                  </>
                ) : (
                  <>
                    <Face name={user.displayName} src={account?.avatarDataUrl || data.people.find((person) => person.id === user.personId)?.avatarDataUrl} size={34} />
                    <i className="presence" />
                  </>
                )}
              </button>
              {accountOpen && (
                <div className="account-menu">
                  <p className="text-sm font-semibold">{user.displayName}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {platformDuty || pack.roleTitles[user.role] || user.role}
                    {user.role !== "super_admin" ? ` · ${orgName}` : ""}
                  </p>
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
                    <Link href={user.role === "super_admin" ? "/app/platform/configuration" : "/app/settings"} className="btn ghost slim" onClick={() => setAccountOpen(false)}><Settings size={14} /> {tx("Settings")}</Link>
                  </div>
                  <button className="btn ghost slim mt-2 w-full" onClick={async () => { const res = await logoutAction(); router.push(res?.redirectTo || (user.role === "super_admin" ? "/admin" : "/login")); router.refresh(); }}><LogOut size={14} /> {copy("app.signout")}</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="page-enter px-4 py-6 md:px-8"><ProfileHost>{children}</ProfileHost></div>
        {assist && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-4 right-4 z-40 w-[min(100vw-2rem,26rem)] overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
          >
            <AssistantPanel
              kicker={user.role === "super_admin" ? "Aegis Control Plane AI" : "Aegis AI"}
              contextBadge={aiContextLabel}
              title={`Assistant for ${user.displayName}`}
              hint={
                user.role === "super_admin"
                  ? "Ask for an executive briefing, organisation details by name, renewal risks, seat utilisation, open support tickets, or security & audit status. Employee records stay isolated inside each organisation."
                  : "Ask for an executive briefing, look up any employee or critical role by name, check leave cover, KPI performance, credentials, or AutoPilot drafts. I analyze live data — a person approves every decision."
              }
              prompts={aiPrompts}
              kick={assistKick}
              reply={assistReply}
              onClose={() => setAssist(false)}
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
            const result = await markNoticeReadAction(activeNotice.id, read);
            if (result.snapshot) setData(result.snapshot);
          }}
          onDelete={async () => {
            const id = activeNotice.id;
            setActiveNoticeId(null);
            const result = await deleteEntryAction("notice", id);
            if (result.ok && result.snapshot) setData(result.snapshot);
          }}
        />
      )}
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-start bg-black/45 px-4 pt-24 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="glass pop-in mx-auto w-full max-w-lg p-4" onClick={(event) => event.stopPropagation()}>
            <input autoFocus className="field" placeholder={user.role === "super_admin" ? "Organisations, support, configuration…" : "People, leave, succession…"} value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Command palette" />
            <div className="mt-3 space-y-1">
              {hits.map((hit) => (
                <Link key={hit.label + hit.href} href={hit.href} className="row-link text-sm" onClick={() => setOpen(false)}>{hit.label}</Link>
              ))}
              {query && hits.length === 0 && <p className="px-2 py-3 text-sm text-[var(--muted)]">No matches.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
