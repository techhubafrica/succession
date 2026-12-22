"use client";

import { createContext, useCallback, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { savePrefsAction } from "@/lib/actions";
import { translate, type Locale } from "@/lib/i18n";
import { translatePhrase } from "@/lib/i18n-phrases";
import { contrastRatio, cssVars, getPack, resolveTheme, term } from "@/lib/packs";
import { DEFAULT_SUBSCRIPTION_PLANS, planAllowsEntitlement, type PlanEntitlementKey, type SubscriptionPlanCard } from "@/lib/payment-types";
import type { IndustryPack, SessionUser, Snapshot } from "@/lib/types";

type Workspace = {
  data: Snapshot;
  setData: (snapshot: Snapshot) => void;
  user: SessionUser;
  t: (key: string) => string;
  copy: (key: string) => string;
  tx: (text: string) => string;
  locale: Locale;
  setLocale: (next: Locale) => Promise<void>;
  orgName: string;
  orgLogo?: string;
  orgCover?: string;
  pack: IndustryPack;
  activePlan: SubscriptionPlanCard;
  hasPlanFeature: (key: PlanEntitlementKey) => boolean;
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
  const [data, setData] = useState(snapshot);
  useEffect(() => {
    setData(snapshot);
  }, [snapshot]);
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

  const effectiveMode = prefs?.mode ?? (!isPlatform ? rawBrand.defaultMode : undefined) ?? "light";
  const brand = {
    ...rawBrand,
    primary: rawBrand.primary || (effectiveMode === "dark" ? "#3B82F6" : "#1E63F5"),
    accent: rawBrand.accent || (effectiveMode === "dark" ? "#22C55E" : "#16A34A"),
    secondary: rawBrand.secondary || (effectiveMode === "dark" ? "#CBD5E1" : "#0D1B3E"),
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
      setData((prev) => ({
        ...prev,
        prefs: {
          ...prev.prefs,
          [user.id]: { ...prev.prefs[user.id], locale: next },
        },
      }));
      if (typeof window !== "undefined") {
        window.localStorage.setItem("aegis-locale", next);
      }
      const result = await savePrefsAction({ locale: next });
      if (result.ok && result.snapshot) {
        setData(result.snapshot);
      }
    },
    [user.id],
  );

  const account = data.users.find((row) => row.id === user.id);
  const session = account ? { ...user, displayName: account.displayName } : user;
  const orgName = isPlatform ? "Platform Control" : (rawBrand.brandName || data.tenant.name || "Organisation");
  const fallbackLogo = data.tenant.id === "ten-meridian" ? "/brand/meridian-mark.jpg" : undefined;
  const fallbackCover = data.tenant.id === "ten-meridian" ? "/brand/meridian-hq.jpg" : undefined;
  const orgLogo = isPlatform ? "/brand/system-logo.jpg" : (rawBrand.logoDataUrl || fallbackLogo);
  const orgCover = isPlatform ? undefined : (rawBrand.coverDataUrl || fallbackCover);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    if (!isPlatform && orgName) {
      document.title = `${orgName} · Workspace`;
    }
  }, [isPlatform, orgName]);

  const customPrimary = !isPlatform ? rawBrand.primary : undefined;
  const customSecondary = !isPlatform ? rawBrand.secondary : undefined;
  const customAccent = !isPlatform ? rawBrand.accent : undefined;
  const customSidebar = !isPlatform ? rawBrand.sidebarColor : undefined;
  const customRadius = !isPlatform ? rawBrand.radius : undefined;
  const customDisplayFont = !isPlatform ? rawBrand.fontDisplay : undefined;
  const customBodyFont = !isPlatform ? rawBrand.fontBody : undefined;

  const activePrimary = customPrimary || (theme.mode === "dark" ? "#3B82F6" : "#1E63F5");
  const activeSecondary = customSecondary || (theme.mode === "dark" ? "#CBD5E1" : "#0D1B3E");
  const activeAccent = customAccent || (theme.mode === "dark" ? "#22C55E" : "#16A34A");
  const activeRail = customSidebar || (theme.mode === "dark" ? "#070E20" : "#0D1B3E");
  const onPrimary = contrastRatio(activePrimary, "#FFFFFF") >= 3 ? "#ffffff" : "#0F172A";
  const railInk = contrastRatio(activeRail, "#FFFFFF") >= 3.5 ? "#F1F5F9" : "#0F172A";

  const consolePalette = theme.mode === "dark"
    ? {
        "--bg": "#091020",
        "--bg2": "#0E172B",
        "--ink": "#F8FAFC",
        "--muted": "#94A3B8",
        "--surface": "#111B30",
        "--line": "rgba(148,163,184,0.14)",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#22C55E",
        "--warning": "#F59E0B",
        "--danger": "#F87171",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#0F2922",
      }
    : {
        "--bg": "#F5F7FB",
        "--bg2": "#EEF2F8",
        "--ink": "#0F172A",
        "--muted": "#64748B",
        "--surface": "#FFFFFF",
        "--line": "#E6ECF5",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#16A34A",
        "--warning": "#D97706",
        "--danger": "#DC2626",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#ECFDF3",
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
    <Ctx.Provider value={{ data, setData, user: session, t, copy, tx, locale, setLocale, orgName, orgLogo, orgCover, pack, activePlan: resolvedPlan, hasPlanFeature }}>
      <div className="studio min-h-screen" data-mode={theme.mode} data-bg={theme.background} data-density={theme.density} data-pack={data.tenant.packSlug} style={style}>
        {children}
      </div>
    </Ctx.Provider>
  );
}
