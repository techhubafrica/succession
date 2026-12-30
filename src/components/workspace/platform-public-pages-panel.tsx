"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Globe2, Megaphone, RotateCcw, Sparkles } from "lucide-react";
import { useWorkspace } from "@/components/workspace/state";
import { DEFAULT_PUBLIC_CONTENT, type PublicSiteContent } from "@/lib/social";
import { platformConfigAction } from "@/lib/suite-actions";
import { resolvePlatformConfig } from "@/lib/suite";
import type { Snapshot } from "@/lib/types";

type Runner = (
  pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>,
  successMessage?: string,
) => Promise<boolean>;

export function PlatformPublicPagesPanel({
  canConfig,
  onRun,
}: {
  canConfig: boolean;
  onRun: Runner;
}) {
  const { data } = useWorkspace();
  const resolved = resolvePlatformConfig(data.platformConfig);
  const [draft, setDraft] = useState<PublicSiteContent>({ ...resolved.publicContent });
  const [saving, setSaving] = useState(false);

  function setField<K extends keyof PublicSiteContent>(key: K, value: PublicSiteContent[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!canConfig || saving) return;
    setSaving(true);
    await onRun(
      platformConfigAction({ publicContent: draft }),
      "Public landing page and site content updated live.",
    );
    setSaving(false);
  }

  function handleReset() {
    setDraft({ ...DEFAULT_PUBLIC_CONTENT });
  }

  return (
    <form className="space-y-5" onSubmit={handleSave}>
      {/* Header Ribbon */}
      <div
        className="relative overflow-hidden rounded-3xl border border-[var(--line)] px-6 py-5 text-white shadow-sm"
        style={{
          background:
            "radial-gradient(460px 220px at 96% 8%, rgba(234, 145, 33, 0.42), transparent 60%), linear-gradient(135deg, #094F2A 0%, #0E7A40 58%, #11924D 100%)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[0.7rem] font-extrabold uppercase tracking-[0.16em] text-[#FEF3C7]">
              <Globe2 size={13} /> Public Website Content Manager
            </p>
            <h2 className="display mt-1 text-xl font-extrabold text-white sm:text-2xl">
              Edit Public Landing Page &amp; Website Copy
            </h2>
            <p className="mt-1 text-xs text-white/85 sm:text-sm">
              Update headlines, announcement banners, button text, section summaries, and footer copy shown to visitors on the public website.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn ghost slim !border-white/30 !bg-white/10 !text-white hover:!bg-white/20"
            >
              <ExternalLink size={14} /> Preview Live Site
            </a>
            {canConfig && (
              <button
                type="submit"
                disabled={saving}
                className="btn slim !border-white/20 !bg-[#D76909] !text-white hover:!bg-[#EA9121]"
              >
                <CheckCircle2 size={14} /> {saving ? "Publishing…" : "Publish Changes"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 1. Optional Top Announcement Strip */}
      <section className="suite-card space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#D76909]/12 text-[#D76909]">
              <Megaphone size={17} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--ink)]">Top Announcement Banner</h3>
              <p className="text-xs text-[var(--muted)]">
                Optional promotional or notice strip displayed above the public website navigation bar.
              </p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--ink)]">
            <input
              type="checkbox"
              className="h-4 w-4 rounded accent-[var(--primary)]"
              checked={draft.announcementEnabled}
              disabled={!canConfig}
              onChange={(e) => setField("announcementEnabled", e.target.checked)}
            />
            Show Banner
          </label>
        </div>

        <label className="field-label">
          Banner Message
          <input
            className="field"
            disabled={!canConfig}
            value={draft.announcementText}
            onChange={(e) => setField("announcementText", e.target.value)}
            placeholder="e.g. New: Automated Workforce Continuity & Readiness Suite — Book a walkthrough today!"
          />
        </label>

        {draft.announcementEnabled && draft.announcementText.trim() && (
          <div
            className="rounded-xl px-4 py-2 text-center text-xs font-semibold text-white"
            style={{ background: "linear-gradient(90deg, #094F2A, #0E7A40, #D76909)" }}
          >
            Preview: {draft.announcementText}
          </div>
        )}
      </section>

      {/* 2. Brand & Hero Section */}
      <section className="suite-card space-y-4">
        <div className="flex items-center gap-2.5 border-b border-[var(--line)] pb-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0E7A40]/12 text-[#0E7A40]">
            <Sparkles size={17} />
          </span>
          <div>
            <h3 className="text-sm font-bold text-[var(--ink)]">Brand Header &amp; Landing Hero</h3>
            <p className="text-xs text-[var(--muted)]">
              First impression text, hero badge, main headlines, and call-to-action buttons on the homepage.
            </p>
          </div>
        </div>

        <div className="grid gap-3.5 md:grid-cols-2">
          <label className="field-label">
            Public Brand Title
            <input
              className="field"
              disabled={!canConfig}
              value={draft.brandTitle}
              onChange={(e) => setField("brandTitle", e.target.value)}
            />
          </label>
          <label className="field-label">
            Brand Subtitle / Owner Tag
            <input
              className="field"
              disabled={!canConfig}
              value={draft.brandSubtitle}
              onChange={(e) => setField("brandSubtitle", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Hero Top Pill Badge
            <input
              className="field"
              disabled={!canConfig}
              value={draft.heroBadge}
              onChange={(e) => setField("heroBadge", e.target.value)}
            />
          </label>
          <label className="field-label">
            Hero Headline — Line 1
            <input
              className="field"
              disabled={!canConfig}
              value={draft.heroHeadlineLine1}
              onChange={(e) => setField("heroHeadlineLine1", e.target.value)}
            />
          </label>
          <label className="field-label">
            Hero Headline — Highlighted Line 2
            <input
              className="field"
              disabled={!canConfig}
              value={draft.heroHeadlineLine2}
              onChange={(e) => setField("heroHeadlineLine2", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Hero Subheadline Description
            <textarea
              className="field"
              rows={2}
              disabled={!canConfig}
              value={draft.heroSubheadline}
              onChange={(e) => setField("heroSubheadline", e.target.value)}
            />
          </label>
          <label className="field-label">
            Hero Primary Button Label
            <input
              className="field"
              disabled={!canConfig}
              value={draft.heroPrimaryCta}
              onChange={(e) => setField("heroPrimaryCta", e.target.value)}
            />
          </label>
          <label className="field-label">
            Hero Secondary Button Label
            <input
              className="field"
              disabled={!canConfig}
              value={draft.heroSecondaryCta}
              onChange={(e) => setField("heroSecondaryCta", e.target.value)}
            />
          </label>
        </div>
      </section>

      {/* 3. Homepage Sections */}
      <section className="suite-card space-y-4">
        <div className="border-b border-[var(--line)] pb-3">
          <h3 className="text-sm font-bold text-[var(--ink)]">Landing Page Sections</h3>
          <p className="text-xs text-[var(--muted)]">
            Customize titles and subtitles for the Trust Bar, Operating Suite, Industry Morph, and Pricing sections.
          </p>
        </div>

        <div className="grid gap-3.5 md:grid-cols-2">
          <label className="field-label md:col-span-2">
            Trust &amp; Compliance Bar Heading
            <input
              className="field"
              disabled={!canConfig}
              value={draft.trustBarTitle}
              onChange={(e) => setField("trustBarTitle", e.target.value)}
            />
          </label>
          <label className="field-label">
            Operating Suite Kicker
            <input
              className="field"
              disabled={!canConfig}
              value={draft.suiteKicker}
              onChange={(e) => setField("suiteKicker", e.target.value)}
            />
          </label>
          <label className="field-label">
            Operating Suite Heading
            <input
              className="field"
              disabled={!canConfig}
              value={draft.suiteTitle}
              onChange={(e) => setField("suiteTitle", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Operating Suite Subtitle
            <textarea
              className="field"
              rows={2}
              disabled={!canConfig}
              value={draft.suiteSubtitle}
              onChange={(e) => setField("suiteSubtitle", e.target.value)}
            />
          </label>
          <label className="field-label">
            Industry Morph Kicker
            <input
              className="field"
              disabled={!canConfig}
              value={draft.morphKicker}
              onChange={(e) => setField("morphKicker", e.target.value)}
            />
          </label>
          <label className="field-label">
            Industry Morph Heading
            <input
              className="field"
              disabled={!canConfig}
              value={draft.morphTitle}
              onChange={(e) => setField("morphTitle", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Industry Morph Subtitle
            <textarea
              className="field"
              rows={2}
              disabled={!canConfig}
              value={draft.morphSubtitle}
              onChange={(e) => setField("morphSubtitle", e.target.value)}
            />
          </label>
          <label className="field-label">
            Pricing Section Heading
            <input
              className="field"
              disabled={!canConfig}
              value={draft.pricingTitle}
              onChange={(e) => setField("pricingTitle", e.target.value)}
            />
          </label>
          <label className="field-label">
            Pricing Section Subtitle
            <input
              className="field"
              disabled={!canConfig}
              value={draft.pricingSubtitle}
              onChange={(e) => setField("pricingSubtitle", e.target.value)}
            />
          </label>
        </div>
      </section>

      {/* 4. Final Call-to-Action & Footer */}
      <section className="suite-card space-y-4">
        <div className="border-b border-[var(--line)] pb-3">
          <h3 className="text-sm font-bold text-[var(--ink)]">Final Call-To-Action &amp; Footer</h3>
          <p className="text-xs text-[var(--muted)]">
            Controls the bottom conversion banner and public footer tagline across all public pages.
          </p>
        </div>

        <div className="grid gap-3.5 md:grid-cols-2">
          <label className="field-label md:col-span-2">
            Final CTA Headline
            <input
              className="field"
              disabled={!canConfig}
              value={draft.finalCtaTitle}
              onChange={(e) => setField("finalCtaTitle", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Final CTA Description
            <textarea
              className="field"
              rows={2}
              disabled={!canConfig}
              value={draft.finalCtaBody}
              onChange={(e) => setField("finalCtaBody", e.target.value)}
            />
          </label>
          <label className="field-label">
            Final CTA Primary Button
            <input
              className="field"
              disabled={!canConfig}
              value={draft.finalCtaPrimary}
              onChange={(e) => setField("finalCtaPrimary", e.target.value)}
            />
          </label>
          <label className="field-label">
            Final CTA Secondary Button
            <input
              className="field"
              disabled={!canConfig}
              value={draft.finalCtaSecondary}
              onChange={(e) => setField("finalCtaSecondary", e.target.value)}
            />
          </label>
          <label className="field-label md:col-span-2">
            Footer Brand Statement
            <textarea
              className="field"
              rows={2}
              disabled={!canConfig}
              value={draft.footerTagline}
              onChange={(e) => setField("footerTagline", e.target.value)}
            />
          </label>
        </div>
      </section>

      {canConfig && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-3.5 shadow-xs">
          <button type="button" className="btn ghost slim" onClick={handleReset} disabled={saving}>
            <RotateCcw size={14} /> Reset To Defaults
          </button>
          <button type="submit" className="btn" disabled={saving}>
            <CheckCircle2 size={15} /> {saving ? "Publishing…" : "Save & Publish Public Pages"}
          </button>
        </div>
      )}
    </form>
  );
}
