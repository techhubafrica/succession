"use client";

import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { translate, type Locale } from "@/lib/i18n";
import { cssVars, getPack, resolveTheme, term } from "@/lib/packs";
import type { IndustryPack, SessionUser, Snapshot } from "@/lib/types";

type Workspace = {
  data: Snapshot;
  setData: (snapshot: Snapshot) => void;
  user: SessionUser;
  t: (key: string) => string;
  copy: (key: string) => string;
  pack: IndustryPack;
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace() {
  const value = useContext(Ctx);
  if (!value) throw new Error("Workspace missing");
  return value;
}

export function WorkspaceProvider({ snapshot, user, children }: { snapshot: Snapshot; user: SessionUser; children: ReactNode }) {
  const [data, setData] = useState(snapshot);
  const prefs = data.prefs[user.id];
  const pack = getPack(data.tenant.packSlug);
  const brand = {
    ...data.tenant.brand,
    primary: data.tenant.brand.primary || "#D76909",
    accent: data.tenant.brand.accent || "#1F8A4C",
    secondary: data.tenant.brand.secondary || "#172620",
    density: prefs?.density ?? data.tenant.brand.density,
  };
  const theme = resolveTheme(data.tenant.packSlug, prefs?.mode ?? "light", brand);
  const t = (key: string) => term(data.tenant.packSlug, key, data.tenant.terms);
  const locale = (prefs?.locale ?? "en") as Locale;
  const copy = (key: string) => translate(locale, key);
  const account = data.users.find((row) => row.id === user.id);
  const session = account ? { ...user, displayName: account.displayName } : user;
  const consolePalette = theme.mode === "dark"
    ? {
        "--bg": "#0B1220",
        "--bg2": "#111827",
        "--ink": "#F8FAFC",
        "--muted": "#94A3B8",
        "--surface": "#121A2B",
        "--line": "rgba(255,255,255,0.1)",
        "--primary": "#3B82F6",
        "--secondary": "#E2E8F0",
        "--accent": "#34D399",
        "--success": "#34D399",
        "--warning": "#FBBF24",
        "--danger": "#F87171",
        "--rail": "#07111F",
        "--rail-ink": "#E8EEF6",
        "--on-primary": "#ffffff",
        "--mint": "#14352c",
      }
    : {
        "--bg": "#F4F6FB",
        "--bg2": "#EEF2F8",
        "--ink": "#0F172A",
        "--muted": "#64748B",
        "--surface": "#FFFFFF",
        "--line": "#E6EAF2",
        "--primary": "#2563EB",
        "--secondary": "#0B1F3A",
        "--accent": "#16A34A",
        "--success": "#16A34A",
        "--warning": "#D97706",
        "--danger": "#DC2626",
        "--rail": "#0B1F3A",
        "--rail-ink": "#E8EEF6",
        "--on-primary": "#ffffff",
        "--mint": "#E7F8EF",
      };
  const style = {
    ...cssVars(theme),
    ...consolePalette,
    "--brand-primary": theme.palette.primary,
    "--on-primary": "#ffffff",
    "--radius": "16px",
    "--glass": "0px",
    "--shadow": theme.mode === "dark" ? "0 12px 32px rgba(0,0,0,0.35)" : "0 1px 2px rgba(15,23,42,0.04), 0 10px 28px rgba(15,23,42,0.05)",
    "--font-display": "var(--font-jakarta)",
    "--font-body": "var(--font-jakarta)",
  } as CSSProperties;
  return (
    <Ctx.Provider value={{ data, setData, user: session, t, copy, pack }}>
      <div className="studio min-h-screen" data-mode={theme.mode} data-bg={theme.background} data-density={theme.density} data-pack={data.tenant.packSlug} style={style}>
        {children}
      </div>
    </Ctx.Provider>
  );
}
