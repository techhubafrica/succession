"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Globe2,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { saveBrandAction, saveTermsAction } from "@/lib/actions";
import { saveOrgSettingsAction, saveWhiteLabelAction } from "@/lib/suite-actions";
import { LineTabs, PageHead, Panel, StatTiles, initials } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { contrastRatio, term } from "@/lib/packs";
import { planDomainTier } from "@/lib/payment-types";
import { ROLE_DISPLAY, orgPortalCodeFor } from "@/lib/portal";
import { PLATFORM_BASE_DOMAIN, PLATFORM_DEFAULT_HOST, defaultWhiteLabelConfig } from "@/lib/white-label";
import { useWorkspace } from "@/components/workspace/state";
import type { ColorMode, Density, OrgSettings } from "@/lib/types";

const KEYS = ["employee", "manager", "unit", "kpi", "leave", "workspace", "goal"];

const PRESETS = [
  { name: "Aegis System", primary: "#D76909", accent: "#1F8A4C", secondary: "#172620", sidebar: "#172620" },
  { name: "Forest Grove", primary: "#14804A", accent: "#D76909", secondary: "#0F291E", sidebar: "#0F291E" },
  { name: "Executive Blue", primary: "#2563EB", accent: "#16A34A", secondary: "#0B1F3A", sidebar: "#0B1F3A" },
  { name: "Royal Indigo", primary: "#4F46E5", accent: "#0EA5E9", secondary: "#1E1B4B", sidebar: "#1E1B4B" },
  { name: "Crimson Vault", primary: "#B91C1C", accent: "#D97706", secondary: "#271418", sidebar: "#1F1215" },
  { name: "Slate Teal", primary: "#0F766E", accent: "#2563EB", secondary: "#0F172A", sidebar: "#0F172A" },
];

const FONTS = [
  { label: "Plus Jakarta Sans", value: "var(--font-jakarta)" },
  { label: "Space Grotesk", value: "var(--font-grotesk)" },
  { label: "Outfit", value: "var(--font-outfit)" },
  { label: "IBM Plex Sans", value: "var(--font-plex)" },
  { label: "Nunito", value: "var(--font-nunito)" },
  { label: "Fraunces (Editorial)", value: "var(--font-fraunces)" },
];

export function CompanySetupScreen() {
  const { data, setData, setMode, user, orgName, orgLogo, orgCover, activePlan, tx } = useWorkspace();
  const [tab, setTab] = useState("brand");

  // Brand state
  const [primary, setPrimary] = useState(data.tenant.brand.primary ?? "#D76909");
  const [accent, setAccent] = useState(data.tenant.brand.accent ?? "#1F8A4C");
  const [secondary, setSecondary] = useState(data.tenant.brand.secondary ?? "#172620");
  const [sidebarColor, setSidebarColor] = useState(data.tenant.brand.sidebarColor ?? "#172620");
  const [name, setName] = useState(data.tenant.brand.brandName || data.tenant.name);
  const [welcome, setWelcome] = useState(data.tenant.welcome);
  const [radius, setRadius] = useState(data.tenant.brand.radius ?? "16px");
  const [fontDisplay, setFontDisplay] = useState(data.tenant.brand.fontDisplay ?? "var(--font-jakarta)");
  const [density, setDensity] = useState<Density>(data.tenant.brand.density ?? "comfortable");
  const [defaultMode, setDefaultMode] = useState<ColorMode>(data.tenant.brand.defaultMode ?? "light");
  const [logoPreview, setLogoPreview] = useState<string>(orgLogo ?? "");
  const [coverPreview, setCoverPreview] = useState<string>(orgCover ?? "");
  const [terms, setTerms] = useState<Record<string, string>>({ ...data.tenant.terms });

  // System & subdomain state
  const settings: OrgSettings = data.tenant.settings ?? {
    type: "Organisation",
    industry: data.tenant.sectorLabel || "General",
    contactEmail: "",
    contactPhone: "",
    locations: [data.tenant.country || "Headquarters"],
    financialYearStart: "01-01",
    planningPeriod: "FY2026",
    approvalOwner: "executive",
    retentionYears: 7,
    assessmentMethod: "Evidence-based position readiness assessment.",
  };
  const wl = settings.whiteLabel ?? defaultWhiteLabelConfig();
  const [subdomainSlug, setSubdomainSlug] = useState(wl.subdomainSlug ?? "");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState("");

  const ratio = contrastRatio(primary, "#FFFFFF");
  const tier = planDomainTier(activePlan);
  const orgAccounts = data.users.filter((account) => !account.platformRole);

  async function publishBrand(overrides?: { logoDataUrl?: string; coverDataUrl?: string }) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await saveBrandAction({
        brandName: name.trim() || data.tenant.name,
        welcome,
        primary,
        accent,
        secondary,
        sidebarColor,
        radius,
        fontDisplay,
        fontBody: fontDisplay,
        density,
        defaultMode,
        ...(overrides?.logoDataUrl !== undefined ? { logoDataUrl: overrides.logoDataUrl } : {}),
        ...(overrides?.coverDataUrl !== undefined ? { coverDataUrl: overrides.coverDataUrl } : {}),
      });
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not publish company brand settings.");
      } else {
        setData(result.snapshot);
        setNotice(`Company brand published! Everyone in ${result.snapshot.tenant.brand.brandName || result.snapshot.tenant.name} sees these changes immediately.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish brand settings.");
    } finally {
      setBusy(false);
    }
  }

  function handleImageUpload(file: File, kind: "logo" | "cover") {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Use a PNG, JPEG or WebP image. SVG files are not allowed.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? "");
      if (kind === "logo") {
        setLogoPreview(dataUrl);
        await publishBrand({ logoDataUrl: dataUrl });
      } else {
        setCoverPreview(dataUrl);
        await publishBrand({ coverDataUrl: dataUrl });
      }
    };
    reader.readAsDataURL(file);
  }

  const activeHostDisplay =
    tier === "custom_domain" && wl.customDomain
      ? wl.customDomain
      : tier !== "shared" && wl.subdomainSlug
        ? `${wl.subdomainSlug}.${PLATFORM_BASE_DOMAIN}`
        : PLATFORM_DEFAULT_HOST;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Palette size={22} />}
        title="Company Setup"
        subtitle="Configure your company brand, visual identity, system settings, terminology, and sign-in portals in one place."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {tab === "portals" && (
              <ExportMenu
                getData={() => ({
                  filename: `${orgName}-signin-links`,
                  sheetName: "Sign-in Links",
                  headers: ["Name", "Username", "Email", "Role", "Sign-in URL"],
                  rows: orgAccounts.map((acc) => [
                    acc.displayName,
                    acc.username,
                    acc.email,
                    ROLE_DISPLAY[acc.role] ?? acc.role,
                    acc.portalCode ? `${typeof window !== "undefined" ? window.location.origin : ""}/portal/${acc.portalCode}` : "",
                  ]),
                })}
              />
            )}
            {user.role === "institution_admin" && (
              <Link href="/app/white-label" className="btn ghost slim">
                <Globe2 size={14} /> White Labelling &amp; DNS
              </Link>
            )}
            {tab === "brand" && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void publishBrand()}
              >
                <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Save Company Brand")}
              </button>
            )}
          </div>
        )}
      />

      <StatTiles items={[
        { label: "Active Plan", value: activePlan.name, note: activeHostDisplay, tone: "blue" },
        { label: "Contrast", value: `${ratio.toFixed(1)}:1`, note: ratio < 3 ? "Deepen the primary" : "Readable on white", tone: ratio < 3 ? "amber" : "green" },
        { label: "Custom Words", value: String(Object.values(terms).filter((v) => v.trim()).length), tone: "teal" },
        { label: "Portal Links", value: String(orgAccounts.filter((a) => a.portalCode).length), tone: "green" },
      ]} />

      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "brand", label: "Brand & Identity" },
          { id: "system", label: "System & Governance" },
          { id: "words", label: "Terminology" },
          { id: "portals", label: "Domain & Sign-in Links" },
        ]}
      />

      {error && (
        <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2.5 text-sm font-medium text-[var(--success)]" role="status">
          {notice}
        </p>
      )}

      {tab === "brand" && (
        <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <Panel title="Company Brand & Appearance" icon={<Palette size={15} />}>
            <div className="grid gap-3">
              <label className="field-label">Company / Institution name
                <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your organisation name" />
              </label>
              <label className="field-label">Welcome line
                <input className="field mt-1" value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder="Welcome message shown across the workspace" />
              </label>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="color-pick text-sm">Primary <input type="color" value={primary} onChange={(e) => setPrimary(e.target.value)} aria-label="Primary colour" /></label>
                <label className="color-pick text-sm">Accent <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Accent colour" /></label>
                <label className="color-pick text-sm">Secondary <input type="color" value={secondary} onChange={(e) => setSecondary(e.target.value)} aria-label="Secondary colour" /></label>
                <label className="color-pick text-sm">Sidebar <input type="color" value={sidebarColor} onChange={(e) => setSidebarColor(e.target.value)} aria-label="Sidebar colour" /></label>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">Theme presets</p>
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      className="chip inline-flex cursor-pointer items-center gap-1.5 text-xs"
                      onClick={() => {
                        setPrimary(preset.primary);
                        setAccent(preset.accent);
                        setSecondary(preset.secondary);
                        setSidebarColor(preset.sidebar);
                      }}
                    >
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: preset.primary }} />
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="field-label">Typography
                  <select className="field" value={fontDisplay} onChange={(e) => setFontDisplay(e.target.value)}>
                    {FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </label>
                <label className="field-label">Layout density
                  <select className="field" value={density} onChange={(e) => setDensity(e.target.value as Density)}>
                    <option value="compact">Compact</option>
                    <option value="comfortable">Comfortable</option>
                    <option value="spacious">Spacious</option>
                  </select>
                </label>
              </div>
              <label className="block text-sm">Corner radius ({radius})
                <input className="mt-1 w-full" type="range" min={0} max={28} value={parseInt(radius, 10) || 0} onChange={(e) => setRadius(`${e.target.value}px`)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--line)] p-3">
                  <label className="block text-sm font-medium">Company logo
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleImageUpload(file, "logo"); }} />
                  </label>
                  {logoPreview && (
                    <button
                      type="button"
                      className="btn ghost slim mt-2"
                      onClick={() => { setLogoPreview(""); void publishBrand({ logoDataUrl: "" }); }}
                    >
                      <Trash2 size={13} /> Remove logo
                    </button>
                  )}
                </div>
                <div className="rounded-2xl border border-[var(--line)] p-3">
                  <label className="block text-sm font-medium">Cover banner
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleImageUpload(file, "cover"); }} />
                  </label>
                  {coverPreview && (
                    <button
                      type="button"
                      className="btn ghost slim mt-2"
                      onClick={() => { setCoverPreview(""); void publishBrand({ coverDataUrl: "" }); }}
                    >
                      <Trash2 size={13} /> Remove cover
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void publishBrand()}
                >
                  <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Save Company Brand")}
                </button>
                <button
                  type="button"
                  className={defaultMode === "light" ? "btn slim" : "btn ghost slim"}
                  onClick={() => {
                    setDefaultMode("light");
                    void setMode("light");
                    setNotice("Switched to light mode.");
                  }}
                >{tx("Light")}</button>
                <button
                  type="button"
                  className={defaultMode === "dark" ? "btn slim" : "btn ghost slim"}
                  onClick={() => {
                    setDefaultMode("dark");
                    void setMode("dark");
                    setNotice("Switched to dark mode.");
                  }}
                >{tx("Dark")}</button>
              </div>
            </div>
          </Panel>
          <Panel title="Live Brand Preview">
            <p className="mb-3 text-xs text-[var(--muted)]">Preview of how your sidebar and dashboard look for every user in {name || orgName}.</p>
            <div className="overflow-hidden border border-[var(--line)] shadow-sm" style={{ borderRadius: radius }}>
              <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: sidebarColor }}>
                {logoPreview ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={logoPreview} alt="Organisation logo" className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/20" />
                ) : (
                  <span className="grid h-9 w-9 place-items-center rounded-lg text-xs font-bold text-white" style={{ background: primary }}>
                    {initials(name || orgName)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold" style={{ fontFamily: fontDisplay }}>{name || orgName}</p>
                  <p className="truncate text-[0.7rem] opacity-75">{data.tenant.sectorLabel}</p>
                </div>
              </div>
              {coverPreview && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={coverPreview} alt="Cover preview" className="h-28 w-full object-cover" />
              )}
              <div className="space-y-3 bg-[var(--surface)] p-4">
                <p className="text-sm text-[var(--muted)]">{welcome || "Welcome to your company workspace."}</p>
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-3 text-white" style={{ background: primary, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Primary</p><p className="mt-1 text-sm font-bold">Buttons</p></div>
                  <div className="p-3 text-white" style={{ background: accent, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Accent</p><p className="mt-1 text-sm font-bold">Badges</p></div>
                  <div className="p-3 text-white" style={{ background: secondary, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Secondary</p><p className="mt-1 text-sm font-bold">Headers</p></div>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "system" && (
        <Panel title="System & Organisational Configuration" icon={<SlidersHorizontal size={15} />}>
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              setNotice("");
              try {
                const form = new FormData(event.currentTarget);
                const next: OrgSettings = {
                  ...settings,
                  type: String(form.get("type")),
                  industry: String(form.get("industry")),
                  contactEmail: String(form.get("email")),
                  contactPhone: String(form.get("phone")),
                  locations: String(form.get("locations")).split(",").map((item) => item.trim()).filter(Boolean),
                  financialYearStart: String(form.get("yearStart")),
                  planningPeriod: String(form.get("period")),
                  approvalOwner: String(form.get("owner")) === "committee" ? "committee" : "executive",
                  retentionYears: Number(form.get("retention")),
                  assessmentMethod: String(form.get("method")),
                };
                const res = await saveOrgSettingsAction(next);
                if (!res.ok) setError(res.error ?? "Could not save system settings.");
                else {
                  setData(res.snapshot);
                  setNotice("System settings updated for your company.");
                }
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not save system settings.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field-label">Company / Organisation type<input className="field" name="type" defaultValue={settings.type} /></label>
            <label className="field-label">Industry / Sector<input className="field" name="industry" defaultValue={settings.industry} /></label>
            <label className="field-label">Contact email<input className="field" name="email" type="email" defaultValue={settings.contactEmail} /></label>
            <label className="field-label">Contact phone<input className="field" name="phone" defaultValue={settings.contactPhone} /></label>
            <label className="field-label md:col-span-2">Locations / Headquarters (comma-separated)<input className="field" name="locations" defaultValue={settings.locations.join(", ")} /></label>
            <label className="field-label">Financial year start (MM-DD)<input className="field" name="yearStart" defaultValue={settings.financialYearStart} /></label>
            <label className="field-label">Active planning period<input className="field" name="period" defaultValue={settings.planningPeriod} /></label>
            <label className="field-label">Final succession plan approver
              <select className="field" name="owner" defaultValue={settings.approvalOwner}>
                <option value="executive">Executive management</option>
                <option value="committee">Succession committee</option>
              </select>
            </label>
            <label className="field-label">Record retention (years)<input className="field" name="retention" type="number" min={1} max={25} defaultValue={settings.retentionYears} /></label>
            <label className="field-label md:col-span-2">Assessment methodology<textarea className="field" name="method" defaultValue={settings.assessmentMethod} /></label>
            <div className="md:col-span-2 flex flex-wrap gap-2">
              <button type="submit" className="btn" disabled={busy}>
                <Building2 size={15} /> {busy ? "Saving…" : "Save System Setup"}
              </button>
              <Link href="/app/workflows" className="btn ghost">
                Configure Approval Chains &amp; Decision Makers →
              </Link>
            </div>
          </form>
        </Panel>
      )}

      {tab === "words" && (
        <Panel title="Custom Terminology Across Your System">
          <p className="mb-3 text-sm text-[var(--muted)]">Adapt labels used throughout the workspace to match your organisation&apos;s internal language.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {KEYS.map((key) => (
              <label key={key} className="block text-sm">{term(data.tenant.packSlug, key)}
                <input className="field mt-1" value={terms[key] ?? ""} placeholder={term(data.tenant.packSlug, key)} onChange={(e) => setTerms({ ...terms, [key]: e.target.value })} />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="btn mt-4"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              setNotice("");
              try {
                const cleaned = Object.fromEntries(Object.entries(terms).filter(([, value]) => value.trim()));
                const result = await saveTermsAction(cleaned);
                if (!result.ok || !result.snapshot) setError(result.error ?? "Could not publish words.");
                else {
                  setData(result.snapshot);
                  setNotice("Custom terminology published across the workspace.");
                }
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not publish terminology.");
              } finally {
                setBusy(false);
              }
            }}
          >{busy ? "Publishing…" : tx("Publish Terminology")}</button>
        </Panel>
      )}

      {tab === "portals" && (
        <div className="space-y-4">
          <Panel title="Workspace Domain & Subdomain">
            <div className="space-y-3 text-sm">
              <p className="text-[var(--muted)]">
                Current Plan: <strong className="text-[var(--ink)]">{activePlan.name}</strong> · Active Workspace Host:{" "}
                <code className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
                  https://{activeHostDisplay}
                </code>
              </p>

              {tier === "shared" && (
                <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-4">
                  <p className="font-semibold">Standard Plan — Shared Platform Host</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Your Standard plan operates on <strong>{PLATFORM_DEFAULT_HOST}</strong>. Upgrade to <strong>Premium</strong> to choose your own subdomain (e.g. <code>sam.{PLATFORM_BASE_DOMAIN}</code>) or <strong>Comprehensive</strong> to connect your own custom domain (e.g. <code>samsuccession.com</code>).
                  </p>
                  <Link href="/subscribe" className="btn slim mt-3">Upgrade Plan</Link>
                </div>
              )}

              {tier !== "shared" && user.role === "institution_admin" && (
                <form
                  className="flex flex-wrap items-end gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(true);
                    setError("");
                    setNotice("");
                    try {
                      const res = await saveWhiteLabelAction({ subdomainSlug });
                      if (!res.ok) setError(res.error ?? "Could not save subdomain.");
                      else {
                        setData(res.snapshot);
                        setNotice(
                          subdomainSlug.trim()
                            ? `Subdomain updated to ${subdomainSlug.trim().toLowerCase()}.${PLATFORM_BASE_DOMAIN}.`
                            : `Reset to default host ${PLATFORM_DEFAULT_HOST}.`,
                        );
                      }
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not save subdomain.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <label className="field-label flex-1 min-w-[220px]">
                    Branded Subdomain (Premium &amp; Comprehensive)
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        className="field"
                        value={subdomainSlug}
                        onChange={(e) => setSubdomainSlug(e.target.value)}
                        placeholder="e.g. sam"
                      />
                      <span className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--muted)]">
                        .{PLATFORM_BASE_DOMAIN}
                      </span>
                    </div>
                  </label>
                  <button type="submit" className="btn slim" disabled={busy}>
                    {busy ? "Saving…" : "Save Subdomain"}
                  </button>
                  {tier === "custom_domain" && (
                    <Link href="/app/white-label" className="btn ghost slim">
                      Connect Own Domain (DNS) →
                    </Link>
                  )}
                </form>
              )}
            </div>
          </Panel>

          <Panel title="Institution Sign-in URL">
            <p className="text-sm text-[var(--muted)]">
              Share your branded institution sign-in link with anyone in {orgName}. It displays {orgName}&apos;s logo and colours.
            </p>
            {(() => {
              const orgPath = `/portal/${orgPortalCodeFor(orgName)}`;
              return (
                <div className="approval-card mt-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{orgName}</p>
                    <p className="text-xs text-[var(--muted)]">Institution branded sign-in portal</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-2.5 py-1 text-xs text-[var(--primary)]">
                      {orgPath}
                    </code>
                    <button
                      type="button"
                      className="btn ghost slim"
                      onClick={async () => {
                        await navigator.clipboard.writeText(`${window.location.origin}${orgPath}`);
                        setCopiedId("__org__");
                        window.setTimeout(() => setCopiedId(""), 1800);
                      }}
                    >
                      {copiedId === "__org__" ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === "__org__" ? tx("Copied") : tx("Copy link")}
                    </button>
                    <a href={orgPath} target="_blank" rel="noreferrer" className="btn ghost slim">
                      <ExternalLink size={13} /> {tx("Open")}
                    </a>
                  </div>
                </div>
              );
            })()}
          </Panel>

          <Panel title="Personal Sign-in Links">
            <p className="text-sm text-[var(--muted)]">
              Every account has a unique sign-in URL containing {orgName} and the person&apos;s name.
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {orgAccounts.map((account) => {
                const pathUrl = account.portalCode ? `/portal/${account.portalCode}` : "";
                return (
                  <li key={account.id} className="approval-card flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{account.displayName}</p>
                      <p className="text-xs text-[var(--muted)]">{orgName}&apos;s {ROLE_DISPLAY[account.role] ?? account.role} · {account.username}</p>
                    </div>
                    {pathUrl ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-2.5 py-1 text-xs text-[var(--primary)]">
                          {pathUrl}
                        </code>
                        <button
                          type="button"
                          className="btn ghost slim"
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${window.location.origin}${pathUrl}`);
                            setCopiedId(account.id);
                            window.setTimeout(() => setCopiedId(""), 1800);
                          }}
                        >
                          {copiedId === account.id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === account.id ? tx("Copied") : tx("Copy link")}
                        </button>
                        <a href={pathUrl} target="_blank" rel="noreferrer" className="btn ghost slim">
                          <ExternalLink size={13} /> {tx("Open")}
                        </a>
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--muted)]">pending</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
