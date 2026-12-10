"use client";

import { ThemeScope } from "@/components/theme";
import { DashboardPreview } from "@/components/marketing/preview";
import { getPack } from "@/lib/packs";
import type { Sector } from "@/lib/types";

export function IndustryBody({ sector }: { sector: Sector }) {
  const pack = getPack(sector.packSlug);
  return (
    <ThemeScope slug={pack.slug} className="mx-auto max-w-5xl px-4 py-14">
      <p className="kicker">{sector.group}</p>
      <h1 className="display mt-3 text-5xl sm:text-6xl">{sector.name}</h1>
      <p className="mt-4 max-w-2xl text-lg text-[var(--muted)]">{sector.blurb}</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
        <ul className="space-y-3">
          {sector.pains.map((pain) => (
            <li key={pain} className="glass p-4">{pain}</li>
          ))}
          <li className="text-sm text-[var(--muted)]">Ladder: {pack.careerLadder.join(" → ")}</li>
        </ul>
        <DashboardPreview slug={pack.slug} />
      </div>
    </ThemeScope>
  );
}
