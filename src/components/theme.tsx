"use client";

import type { CSSProperties, ReactNode } from "react";
import { cssVars, resolveTheme, term } from "@/lib/packs";
import type { BrandOverride, ColorMode } from "@/lib/types";

export function ThemeScope({
  slug,
  mode,
  brand,
  terms,
  className,
  children,
}: {
  slug: string;
  mode?: ColorMode;
  brand?: BrandOverride;
  terms?: Record<string, string>;
  className?: string;
  children: ReactNode;
}) {
  const theme = resolveTheme(slug, mode, brand);
  return (
    <div className={`mesh min-h-full text-[var(--ink)] ${className ?? ""}`} data-mode={theme.mode} data-bg={theme.background} data-pack={slug} style={cssVars(theme) as CSSProperties}>
      <span className="sr-only">{term(slug, "workspace", terms)}</span>
      {children}
    </div>
  );
}
