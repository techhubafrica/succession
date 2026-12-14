"use client";

import { createContext, useCallback, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { savePrefsAction } from "@/lib/actions";
import { translate, type Locale } from "@/lib/i18n";
import { translatePhrase } from "@/lib/i18n-phrases";
import { contrastRatio, cssVars, getPack, resolveTheme, term } from "@/lib/packs";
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

export function WorkspaceProvider({ snapshot, user, children }: { snapshot: Snapshot; user: SessionUser; children: ReactNode }) {
  const [data, setData] = useState(snapshot);
  const prefs = data.prefs[user.id];
  const isPlatform = user.role === "super_admin";
  const pack = getPack(data.tenant.packSlug);
  const rawBrand = data.tenant.brand ?? {};

  const effectiveMode = prefs?.mode ?? (!isPlatform ? rawBrand.defaultMode : undefined) ?? "light";
  const brand = {
    ...rawBrand,
    primary: rawBrand.primary || (effectiveMode === "dark" ? "#E8882A" : "#D76909"),
    accent: rawBrand.accent || (effectiveMode === "dark" ? "#3DDC97" : "#1F8A4C"),
    secondary: rawBrand.secondary || (effectiveMode === "dark" ? "#C4F2DE" : "#172620"),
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

  const activePrimary = customPrimary || (theme.mode === "dark" ? "#E8882A" : "#D76909");
  const activeSecondary = customSecondary || (theme.mode === "dark" ? "#C4F2DE" : "#172620");
  const activeAccent = customAccent || (theme.mode === "dark" ? "#3DDC97" : "#1F8A4C");
  const activeRail = customSidebar || (theme.mode === "dark" ? "#0F1B16" : "#172620");
  const onPrimary = contrastRatio(activePrimary, "#FFFFFF") >= 3 ? "#ffffff" : "#172620";
  const railInk = contrastRatio(activeRail, "#FFFFFF") >= 3.5 ? "#F2F7F4" : "#172620";

  const consolePalette = theme.mode === "dark"
    ? {
        "--bg": "#0D1512",
        "--bg2": "#131F1A",
        "--ink": "#F7FBF8",
        "--muted": "#A3B8AC",
        "--surface": "#131E19",
        "--line": "rgba(196,242,222,0.12)",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#3DDC97",
        "--warning": "#F59E0B",
        "--danger": "#F87171",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#14352c",
      }
    : {
        "--bg": "#FAF7F4",
        "--bg2": "#F3EFEA",
        "--ink": "#172620",
        "--muted": "#5C6B64",
        "--surface": "#FFFFFF",
        "--line": "#E7E2DC",
        "--primary": activePrimary,
        "--secondary": activeSecondary,
        "--accent": activeAccent,
        "--success": "#14804A",
        "--warning": "#D76909",
        "--danger": "#DC2626",
        "--rail": activeRail,
        "--rail-ink": railInk,
        "--on-primary": onPrimary,
        "--mint": "#E7F8EF",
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
    <Ctx.Provider value={{ data, setData, user: session, t, copy, tx, locale, setLocale, orgName, orgLogo, orgCover, pack }}>
      <div className="studio min-h-screen" data-mode={theme.mode} data-bg={theme.background} data-density={theme.density} data-pack={data.tenant.packSlug} style={style}>
        {children}
      </div>
    </Ctx.Provider>
  );
}
