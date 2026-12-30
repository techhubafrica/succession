"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BackgroundJobsProvider } from "@/components/workspace/background-jobs";
import { ConfirmProvider } from "@/components/workspace/confirm-modal";
import { translate, type Locale } from "@/lib/i18n";
import { translatePhrase } from "@/lib/i18n-phrases";
import { contrastRatio, cssVars, getPack, resolveTheme, term } from "@/lib/packs";
import { DEFAULT_SUBSCRIPTION_PLANS, planAllowsEntitlement, type PlanEntitlementKey, type SubscriptionPlanCard } from "@/lib/payment-types";
import { getAvailableYears, type YearSelection } from "@/lib/year-history";
import type { ColorMode, IndustryPack, SessionUser, Snapshot } from "@/lib/types";

type Workspace = {
  data: Snapshot;
  setData: (snapshot: Snapshot) => void;
  user: SessionUser;
  t: (key: string) => string;
  copy: (key: string) => string;
  tx: (text: string) => string;
  mode: ColorMode;
  setMode: (next: ColorMode) => Promise<void>;
  locale: Locale;
  setLocale: (next: Locale) => Promise<void>;
  orgName: string;
  orgLogo?: string;
  orgCover?: string;
  pack: IndustryPack;
  activePlan: SubscriptionPlanCard;
  hasPlanFeature: (key: PlanEntitlementKey) => boolean;
  currentYear: number;
  selectedYear: YearSelection;
  setSelectedYear: (year: YearSelection) => void;
  availableYears: number[];
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace() {
  const value = useContext(Ctx);
  if (!value) throw new Error("Workspace missing");
  return value;
}

export function useOptionalTx() {
  const value = useContext(Ctx);
  return value?.tx ?? ((text: string) => text);
}

export function useOptionalPersonSex(name: string): "male" | "female" | undefined {
  const value = useContext(Ctx);
  if (!value || !name.trim()) return undefined;
  const target = name.trim().toLowerCase();
  const matched = value.data.people.find(
    (p) => `${p.firstName} ${p.lastName}`.trim().toLowerCase() === target,
  );
  if (matched?.sex) return matched.sex;
  // Also check if displayName matches a User record directly or via its linked Person record
  const matchedUser = value.data.users.find((u) => u.displayName.trim().toLowerCase() === target);
  if (matchedUser?.sex) return matchedUser.sex;
  if (matchedUser?.personId) {
    const linked = value.data.people.find((p) => p.id === matchedUser.personId);
    if (linked?.sex) return linked.sex;
  }
  return undefined;
}

export function WorkspaceProvider({
  snapshot,
  user,
  activePlan,
  children,
}: {
  snapshot: Snapshot;
  user: SessionUser;
  activePlan?: SubscriptionPlanCard;
  children: ReactNode;
}) {
  const [data, setDataRaw] = useState(snapshot);
  const [localMode, setLocalMode] = useState<ColorMode | null>(null);
  const pendingModeRef = useRef<{ mode: ColorMode; until: number } | null>(null);
  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(() => getAvailableYears(data, currentYear), [data, currentYear]);
  const yearStorageKey = `aegis-year-${data.tenant.id}`;
  const [selectedYear, setSelectedYearState] = useState<YearSelection>(currentYear);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.sessionStorage.getItem(yearStorageKey);
    if (!saved) {
      setSelectedYearState(currentYear);
      return;
    }
    if (saved === "all") {
      setSelectedYearState("all");
      return;
    }
    const parsed = Number(saved);
    if (Number.isInteger(parsed) && parsed >= 1990 && parsed <= 2100) {
      setSelectedYearState(parsed);
    }
  }, [currentYear, yearStorageKey]);

  const setSelectedYear = useCallback(
    (next: YearSelection) => {
      setSelectedYearState(next);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(yearStorageKey, String(next));
      }
    },
    [yearStorageKey],
  );

  const setData = useCallback((next: Snapshot) => {
    const guard = pendingModeRef.current;
    if (guard && Date.now() < guard.until) {
      setDataRaw({
        ...next,
        prefs: {
          ...next.prefs,
          [user.id]: { ...next.prefs[user.id], mode: guard.mode },
        },
      });
      return;
    }
    setDataRaw(next);
  }, [user.id]);

  useEffect(() => {
    setData(snapshot);
  }, [setData, snapshot]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(`aegis-mode-${user.id}`);
    if (saved === "light" || saved === "dark") {
      setLocalMode(saved);
    }
  }, [user.id]);

  const prefs = data.prefs[user.id];
  const isPlatform = user.role === "super_admin";
  const resolvedPlan =
    activePlan ??
    DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === data.tenant.plan) ??
    DEFAULT_SUBSCRIPTION_PLANS[0];
  const hasPlanFeature = useCallback(
    (key: PlanEntitlementKey) => (isPlatform ? true : planAllowsEntitlement(resolvedPlan, key)),
    [isPlatform, resolvedPlan],
  );
  const pack = getPack(data.tenant.packSlug);
  const rawBrand = data.tenant.brand ?? {};

  const effectiveMode: ColorMode = localMode ?? prefs?.mode ?? (!isPlatform ? rawBrand.defaultMode : undefined) ?? "light";

  const setMode = useCallback(
    async (next: ColorMode) => {
      // Instant optimistic switch + guard against concurrent 7s background polls reverting mode
      setLocalMode(next);
      pendingModeRef.current = { mode: next, until: Date.now() + 10_000 };
      setDataRaw((prev) => ({
        ...prev,
        prefs: {
          ...prev.prefs,
          [user.id]: { ...prev.prefs[user.id], mode: next },
        },
      }));
      if (typeof window !== "undefined") {
        window.localStorage.setItem(`aegis-mode-${user.id}`, next);
        window.localStorage.setItem("aegis-mode", next);
      }
      try {
        await fetch("/api/workspace/prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ mode: next }),
        });
      } catch {
        // Local mode stays active even if network write is transient
      }
    },
    [user.id],
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.mode = effectiveMode;
    document.documentElement.classList.toggle("dark", effectiveMode === "dark");
    document.documentElement.style.colorScheme = effectiveMode;
  }, [effectiveMode]);
  const brand = {
    ...rawBrand,
    primary: rawBrand.primary || (effectiveMode === "dark" ? "#EA9121" : "#D76909"),
    accent: rawBrand.accent || (effectiveMode === "dark" ? "#22C55E" : "#11924D"),
    secondary: rawBrand.secondary || (effectiveMode === "dark" ? "#11924D" : "#0E7A40"),
    density: prefs?.density ?? rawBrand.density,
  };
  const theme = resolveTheme(data.tenant.packSlug, effectiveMode, brand);
  const t = (key: string) => term(data.tenant.packSlug, key, data.tenant.terms);
  const locale = (prefs?.locale ?? "en") as Locale;
  const copy = useCallback((key: string) => translate(locale, key), [locale]);
  const tx = useCallback((text: string) => translatePhrase(locale, text), [locale]);

  const setLocale = useCallback(
    async (next: Locale) => {
      // Optimistic immediate UI language switch
      setDataRaw((prev) => ({
        ...prev,
        prefs: {
          ...prev.prefs,
          [user.id]: { ...prev.prefs[user.id], locale: next },
        },
      }));
      if (typeof window !== "undefined") {
        window.localStorage.setItem("aegis-locale", next);
      }
      try {
        await fetch("/api/workspace/prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          body: JSON.stringify({ locale: next }),
        });
      } catch {
        // Local locale stays active
      }
    },
    [user.id],
  );

  const account = data.users.find((row) => row.id === user.id);
  const session = account ? { ...user, displayName: account.displayName } : user;
  const primaryOrgId = data.tenant.id === "ten-meridian" ? "org-meridian" : data.tenant.id;
  const linkedPlatformOrg =
    !isPlatform && account?.linkedOrgId && account.linkedOrgId !== primaryOrgId && account.linkedOrgId !== data.tenant.id
      ? data.platformOrgs?.find((o) => o.id === account.linkedOrgId)
      : undefined;
  const orgName = isPlatform
    ? "Platform Control"
    : (linkedPlatformOrg?.name || account?.testInstitutionName || rawBrand.brandName || data.tenant.name || "Organisation");
  const fallbackLogo = data.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : "/brand/techhubafrica-icon.jpg?v=4";
  const fallbackCover = data.tenant.id === "ten-meridian" ? "/brand/meridian-hq.jpg" : undefined;
  const orgLogo = isPlatform
    ? "/brand/system-logo.jpg?v=4"
    : (rawBrand.logoDataUrl || linkedPlatformOrg?.logoUrl || fallbackLogo);
  const orgCover = isPlatform
    ? undefined
    : (rawBrand.coverDataUrl || linkedPlatformOrg?.coverUrl || fallbackCover);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    if (isPlatform) {
      document.title = "Platform Control · Workforce Development & Continuity";
    } else if (orgName) {
      document.title = `${orgName} · Workforce Development & Continuity`;
    }
  }, [isPlatform, orgName]);

  const customPrimary = !isPlatform ? rawBrand.primary : undefined;
  const customSecondary = !isPlatform ? rawBrand.secondary : undefined;
  const customAccent = !isPlatform ? rawBrand.accent : undefined;
  const customSidebar = !isPlatform ? rawBrand.sidebarColor : undefined;
  const customRadius = !isPlatform ? rawBrand.radius : undefined;
  const customDisplayFont = !isPlatform ? rawBrand.fontDisplay : undefined;
  const customBodyFont = !isPlatform ? rawBrand.fontBody : undefined;

  const activePrimary = customPrimary || (theme.mode === "dark" ? "#EA9121" : "#D76909");
  const activeSecondary = customSecondary || (theme.mode === "dark" ? "#11924D" : "#0E7A40");
  const activeAccent = customAccent || (theme.mode === "dark" ? "#22C55E" : "#11924D");
  const activeRail = customSidebar || (theme.mode === "dark" ? "#094F2A" : "#0E7A40");
  const onPrimary = contrastRatio(activePrimary, "#FFFFFF") >= 3 ? "#ffffff" : "#0F172A";
  const railInk = contrastRatio(activeRail, "#FFFFFF") >= 3.5 ? "#FFFFFF" : "#0F172A";

  const consolePalette = theme.mode === "dark"
    ? {
        "--bg": "#07140E",
        "--bg2": "#0B1F15",
        "--ink": "#F8FAFC",
        "--muted": "#9BB3A6",
        "--surface": "#0F271B",
        "--line": "rgba(196,242,222,0.14)",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#22C55E",
        "--warning": "#EA9121",
        "--danger": "#F87171",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#0F2922",
      }
    : {
        "--bg": "#F7FAF8",
        "--bg2": "#EDF5F0",
        "--ink": "#10241A",
        "--muted": "#52685C",
        "--surface": "#FFFFFF",
        "--line": "#DCEAE1",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#0E7A40",
        "--warning": "#D76909",
        "--danger": "#DC2626",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#E6F5EC",
      };

  const style = {
    ...cssVars(theme),
    ...consolePalette,
    "--brand-primary": activePrimary,
    "--on-primary": onPrimary,
    "--radius": customRadius || "16px",
    "--glass": "0px",
    "--shadow": theme.mode === "dark" ? "0 12px 32px rgba(0,0,0,0.35)" : "0 1px 2px rgba(15,23,42,0.04), 0 10px 28px rgba(15,23,42,0.05)",
    "--font-display": customDisplayFont || "var(--font-jakarta)",
    "--font-body": customBodyFont || "var(--font-jakarta)",
  } as CSSProperties;

  return (
    <Ctx.Provider value={{ data, setData, user: session, t, copy, tx, mode: effectiveMode, setMode, locale, setLocale, orgName, orgLogo, orgCover, pack, activePlan: resolvedPlan, hasPlanFeature, currentYear, selectedYear, setSelectedYear, availableYears }}>
      <div className="studio min-h-screen" data-mode={theme.mode} data-bg={theme.background} data-density={theme.density} data-pack={data.tenant.packSlug} style={style}>
        <ConfirmProvider>
          <BackgroundJobsProvider>{children}</BackgroundJobsProvider>
        </ConfirmProvider>
      </div>
    </Ctx.Provider>
  );
}
