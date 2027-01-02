"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Building2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe2,
  Palette,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { saveBrandAction, saveTermsAction } from "@/lib/actions";
import { optimizeImageFileToDataUrl } from "@/lib/image-client";
import { saveOrgSettingsAction, saveWhiteLabelAction } from "@/lib/suite-actions";
import { LineTabs, PageHead, Panel, StatTiles, initials } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { contrastRatio, term } from "@/lib/packs";
import { planDomainTier } from "@/lib/payment-types";
import { ROLE_DISPLAY, orgPortalCodeFor } from "@/lib/portal";
import { PLATFORM_BASE_DOMAIN, PLATFORM_DEFAULT_HOST, defaultWhiteLabelConfig } from "@/lib/white-label";
import { resolveAutoFinancialYearStart, resolveAutoPlanningPeriod } from "@/lib/fiscal-year";
import { useWorkspace } from "@/components/workspace/state";
import type { ColorMode, CycleIndicator, CycleIndicatorCategory, Density, OrgSettings } from "@/lib/types";

const KEYS = ["employee", "manager", "unit", "kpi", "leave", "workspace", "goal"];

const PRESETS = [
  { name: "TechHub Africa", primary: "#D76909", accent: "#11924D", secondary: "#0E7A40", sidebar: "#0E7A40" },
  { name: "Forest Grove", primary: "#14804A", accent: "#D76909", secondary: "#0F291E", sidebar: "#0F291E" },
  { name: "Executive Blue", primary: "#2563EB", accent: "#16A34A", secondary: "#0B1F3A", sidebar: "#0B1F3A" },
  { name: "Royal Indigo", primary: "#4F46E5", accent: "#0EA5E9", secondary: "#1E1B4B", sidebar: "#1E1B4B" },
  { name: "Crimson Vault", primary: "#B91C1C", accent: "#D97706", secondary: "#271418", sidebar: "#1F1215" },
  { name: "Slate Teal", primary: "#0F766E", accent: "#2563EB", secondary: "#0F172A", sidebar: "#0F172A" },
];

const FONTS = [
  { label: "Urbanist & Epilogue (TechHub Africa Default)", value: "var(--font-urbanist)", body: "var(--font-epilogue)" },
  { label: "Plus Jakarta Sans", value: "var(--font-jakarta)", body: "var(--font-jakarta)" },
  { label: "Space Grotesk", value: "var(--font-grotesk)", body: "var(--font-epilogue)" },
  { label: "Outfit", value: "var(--font-outfit)", body: "var(--font-outfit)" },
  { label: "IBM Plex Sans", value: "var(--font-plex)", body: "var(--font-plex)" },
  { label: "Nunito", value: "var(--font-nunito)", body: "var(--font-nunito)" },
  { label: "Fraunces (Editorial)", value: "var(--font-fraunces)", body: "var(--font-epilogue)" },
];

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const CURRENCIES = ["GHS", "USD", "EUR", "GBP", "NGN", "KES", "ZAR", "XOF"];

const TIMEZONES = [
  "Africa/Accra",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "UTC",
];

const BUILTIN_DEFAULT_INDICATORS: CycleIndicator[] = [
  { id: "ind-skill", label: "Has required technical & role skills", category: "skill", required: true },
  { id: "ind-comp", label: "Meets required competency proficiency bar", category: "competency", required: true },
  { id: "ind-lead", label: "Demonstrated leadership readiness", category: "leadership", required: true },
];

export function CompanySetupScreen() {
  const { data, setData, setMode, user, orgName, orgLogo, orgCover, activePlan, tx } = useWorkspace();
  const [tab, setTab] = useState("brand");

  // Brand state
  const [primary, setPrimary] = useState(data.tenant.brand.primary ?? "#D76909");
  const [accent, setAccent] = useState(data.tenant.brand.accent ?? "#11924D");
  const [secondary, setSecondary] = useState(data.tenant.brand.secondary ?? "#0E7A40");
  const [sidebarColor, setSidebarColor] = useState(data.tenant.brand.sidebarColor ?? "#0E7A40");
  const [name, setName] = useState(data.tenant.brand.brandName || data.tenant.name);
  const [welcome, setWelcome] = useState(data.tenant.welcome);
  const [radius, setRadius] = useState(data.tenant.brand.radius ?? "16px");
  const [fontDisplay, setFontDisplay] = useState(data.tenant.brand.fontDisplay ?? "var(--font-urbanist)");
  const [density, setDensity] = useState<Density>(data.tenant.brand.density ?? "comfortable");
  const [defaultMode, setDefaultMode] = useState<ColorMode>(data.tenant.brand.defaultMode ?? "light");
  const [logoPreview, setLogoPreview] = useState<string>(orgLogo ?? "");
  const [coverPreview, setCoverPreview] = useState<string>(orgCover ?? "");
  const [terms, setTerms] = useState<Record<string, string>>({ ...data.tenant.terms });

  useEffect(() => {
    setLogoPreview(orgLogo ?? "");
  }, [orgLogo]);

  useEffect(() => {
    setCoverPreview(orgCover ?? "");
  }, [orgCover]);

  // Settings state
  const settings: OrgSettings = data.tenant.settings ?? {
    type: "Organisation",
    industry: data.tenant.sectorLabel || "General",
    contactEmail: "",
    contactPhone: "",
    locations: [data.tenant.country || "Headquarters"],
    financialYearStart: resolveAutoFinancialYearStart(undefined),
    planningPeriod: resolveAutoPlanningPeriod(undefined),
    approvalOwner: "executive",
    retentionYears: 7,
    assessmentMethod: "Evidence-based position readiness assessment.",
  };

  // Profile & operations state
  const [legalName, setLegalName] = useState(settings.legalName ?? data.tenant.name);
  const [registrationNumber, setRegistrationNumber] = useState(settings.registrationNumber ?? "");
  const [taxId, setTaxId] = useState(settings.taxId ?? "");
  const [website, setWebsite] = useState(settings.website ?? "");
  const [headquartersAddress, setHeadquartersAddress] = useState(settings.headquartersAddress ?? "");
  const [foundedYear, setFoundedYear] = useState(settings.foundedYear ?? "");
  const [missionStatement, setMissionStatement] = useState(settings.missionStatement ?? "");
  const [orgType, setOrgType] = useState(settings.type ?? "Organisation");
  const [industry, setIndustry] = useState(settings.industry ?? data.tenant.sectorLabel);
  const [contactEmail, setContactEmail] = useState(settings.contactEmail ?? "");
  const [contactPhone, setContactPhone] = useState(settings.contactPhone ?? "");
  const [locationsText, setLocationsText] = useState((settings.locations ?? []).join(", "));
  const [currency, setCurrency] = useState(settings.currency ?? "GHS");
  const [timezone, setTimezone] = useState(settings.timezone ?? data.tenant.timezone ?? "Africa/Accra");
  const [workingDays, setWorkingDays] = useState<string[]>(settings.workingDays?.length ? settings.workingDays : ["Mon", "Tue", "Wed", "Thu", "Fri"]);
  const [workingHours, setWorkingHours] = useState(settings.workingHours ?? "08:00 - 17:00");
  const [dateFormat, setDateFormat] = useState<"DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD">(settings.dateFormat ?? "DD/MM/YYYY");

  // HR & Succession defaults state
  const [financialYearStart, setFinancialYearStart] = useState(resolveAutoFinancialYearStart(settings.financialYearStart));
  const [planningPeriod, setPlanningPeriod] = useState(resolveAutoPlanningPeriod(settings.planningPeriod));
  const [approvalOwner, setApprovalOwner] = useState<"committee" | "executive">(settings.approvalOwner ?? "executive");
  const [retentionYears, setRetentionYears] = useState(settings.retentionYears ?? 7);
  const [probationDays, setProbationDays] = useState(settings.probationDays ?? 90);
  const [noticePeriodDays, setNoticePeriodDays] = useState(settings.noticePeriodDays ?? 30);
  const [reviewCadence, setReviewCadence] = useState<"quarterly" | "biannual" | "annual">(settings.reviewCadence ?? "quarterly");
  const [assessmentMethod, setAssessmentMethod] = useState(settings.assessmentMethod ?? "Evidence-based position readiness assessment.");
  const [assessmentMethods, setAssessmentMethods] = useState<string[]>(
    settings.assessmentMethods?.length
      ? settings.assessmentMethods
      : settings.assessmentMethod?.trim()
        ? [settings.assessmentMethod.trim()]
        : ["Evidence-based position readiness assessment."],
  );
  const [newMethodDraft, setNewMethodDraft] = useState("");
  const [showAddMethod, setShowAddMethod] = useState(false);
  const [defaultIndicators, setDefaultIndicators] = useState<CycleIndicator[]>(
    settings.defaultCycleIndicators?.length ? settings.defaultCycleIndicators : BUILTIN_DEFAULT_INDICATORS,
  );
  const [newIndText, setNewIndText] = useState("");
  const [newIndCat, setNewIndCat] = useState<CycleIndicatorCategory>("skill");

  const wl = settings.whiteLabel ?? defaultWhiteLabelConfig();
  const [subdomainSlug, setSubdomainSlug] = useState(wl.subdomainSlug ?? "");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState("");

  const ratio = contrastRatio(primary, "#FFFFFF");
  const tier = planDomainTier(activePlan);
  const orgAccounts = data.users.filter((account) => {
    if (account.platformRole || account.blocked) return false;
    if (account.joinApprovalStatus === "pending" || account.joinApprovalStatus === "rejected") return false;
    if (account.personId) {
      const linked = data.people.find((p) => p.id === account.personId);
      if (linked?.status === "separated") return false;
    }
    return true;
  });

  async function publishBrand(overrides?: { logoDataUrl?: string; coverDataUrl?: string }) {
    setBusy(true);
    setError("");
    setNotice("");
    const selectedFont = FONTS.find((f) => f.value === fontDisplay);
    const nextLogo =
      overrides?.logoDataUrl !== undefined
        ? overrides.logoDataUrl
        : logoPreview && logoPreview !== (orgLogo ?? "")
          ? logoPreview
          : undefined;
    const nextCover =
      overrides?.coverDataUrl !== undefined
        ? overrides.coverDataUrl
        : coverPreview && coverPreview !== (orgCover ?? "")
          ? coverPreview
          : undefined;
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
        fontBody: selectedFont?.body ?? fontDisplay,
        density,
        defaultMode,
        ...(nextLogo !== undefined ? { logoDataUrl: nextLogo } : {}),
        ...(nextCover !== undefined ? { coverDataUrl: nextCover } : {}),
      });
      if (!result.ok || !result.snapshot) {
        if (overrides?.logoDataUrl !== undefined) setLogoPreview(orgLogo ?? "");
        if (overrides?.coverDataUrl !== undefined) setCoverPreview(orgCover ?? "");
        setError(result.error ?? "Could not publish company brand settings.");
      } else {
        setData(result.snapshot);
        setNotice(`Company brand published! Everyone in ${result.snapshot.tenant.brand.brandName || result.snapshot.tenant.name} sees these changes immediately.`);
      }
    } catch (err) {
      if (overrides?.logoDataUrl !== undefined) setLogoPreview(orgLogo ?? "");
      if (overrides?.coverDataUrl !== undefined) setCoverPreview(orgCover ?? "");
      setError(err instanceof Error ? err.message : "Could not publish brand settings.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettingsBundle(successMessage: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next: OrgSettings = {
        ...settings,
        type: orgType.trim() || "Organisation",
        industry: industry.trim() || data.tenant.sectorLabel,
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        locations: locationsText.split(",").map((item) => item.trim()).filter(Boolean),
        legalName: legalName.trim() || undefined,
        registrationNumber: registrationNumber.trim() || undefined,
        taxId: taxId.trim() || undefined,
        website: website.trim() || undefined,
        headquartersAddress: headquartersAddress.trim() || undefined,
        foundedYear: foundedYear.trim() || undefined,
        missionStatement: missionStatement.trim() || undefined,
        currency,
        timezone,
        workingDays,
        workingHours: workingHours.trim() || "08:00 - 17:00",
        dateFormat,
        financialYearStart: resolveAutoFinancialYearStart(financialYearStart.trim()),
        planningPeriod: resolveAutoPlanningPeriod(planningPeriod.trim()),
        approvalOwner,
        retentionYears: Number(retentionYears) || 7,
        probationDays: Number(probationDays) || 90,
        noticePeriodDays: Number(noticePeriodDays) || 30,
        reviewCadence,
        assessmentMethod: assessmentMethod.trim() || assessmentMethods[0] || "Evidence-based position readiness assessment.",
        assessmentMethods: Array.from(
          new Set([assessmentMethod.trim(), ...assessmentMethods].filter(Boolean)),
        ),
        defaultCycleIndicators: defaultIndicators,
      };
      const res = await saveOrgSettingsAction(next);
      if (!res.ok) setError(res.error ?? "Could not save company setup.");
      else {
        setData(res.snapshot);
        setNotice(successMessage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save company setup.");
    } finally {
      setBusy(false);
    }
  }

  async function handleImageUpload(file: File, kind: "logo" | "cover") {
    setError("");
    try {
      const dataUrl = await optimizeImageFileToDataUrl(file, kind);
      if (kind === "logo") {
        setLogoPreview(dataUrl);
        await publishBrand({ logoDataUrl: dataUrl });
      } else {
        setCoverPreview(dataUrl);
        await publishBrand({ coverDataUrl: dataUrl });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process that image. Use a PNG, JPEG, or WebP file.");
    }
  }

  function toggleWorkDay(day: string) {
    setWorkingDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day],
    );
  }

  function addDefaultIndicator() {
    const label = newIndText.trim();
    if (label.length < 2) return;
    if (!defaultIndicators.some((i) => i.label.toLowerCase() === label.toLowerCase())) {
      setDefaultIndicators((prev) => [
        ...prev,
        { id: `ind-${Date.now()}`, label, category: newIndCat, required: true },
      ]);
    }
    setNewIndText("");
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
        subtitle="Configure your company brand, legal & operational profile, HR & succession defaults, terminology, and sign-in portals in one place."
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
              <button type="button" className="btn" disabled={busy} onClick={() => void publishBrand()}>
                <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Save Company Brand")}
              </button>
            )}
          </div>
        )}
      />

      <StatTiles items={[
        { label: "Active Plan", value: activePlan.name, note: activeHostDisplay, tone: "blue" },
        { label: "Brand Contrast", value: `${ratio.toFixed(1)}:1`, note: ratio < 3 ? "Deepen the primary" : "Readable on white", tone: ratio < 3 ? "amber" : "green" },
        { label: "Workweek", value: `${workingDays.length} days`, note: `${currency} · ${timezone}`, tone: "teal" },
        { label: "Preset Indicators", value: String(defaultIndicators.length), note: `${orgAccounts.filter((a) => a.portalCode).length} portal links`, tone: "green" },
      ]} />

      <LineTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "brand", label: "Brand & Identity" },
          { id: "profile", label: "Company Profile & Operations" },
          { id: "system", label: "HR & Succession Defaults" },
          { id: "words", label: "Terminology" },
          { id: "portals", label: "Domain & Sign-In Links" },
        ]}
      />

      <FlashBanner tone="error" message={error} onClose={() => setError("")} />
      <FlashBanner tone="success" message={notice} onClose={() => setNotice("")} />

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
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void handleImageUpload(file, "logo"); }} />
                  </label>
                  {logoPreview && (
                    <button type="button" className="btn ghost slim mt-2" onClick={() => { setLogoPreview(""); void publishBrand({ logoDataUrl: "" }); }}>
                      <Trash2 size={13} /> Remove logo
                    </button>
                  )}
                </div>
                <div className="rounded-2xl border border-[var(--line)] p-3">
                  <label className="block text-sm font-medium">Cover banner
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void handleImageUpload(file, "cover"); }} />
                  </label>
                  {coverPreview && (
                    <button type="button" className="btn ghost slim mt-2" onClick={() => { setCoverPreview(""); void publishBrand({ coverDataUrl: "" }); }}>
                      <Trash2 size={13} /> Remove cover
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button type="button" className="btn" disabled={busy} onClick={() => void publishBrand()}>
                  <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Save Company Brand")}
                </button>
                <button type="button" className={defaultMode === "light" ? "btn slim" : "btn ghost slim"} onClick={() => { setDefaultMode("light"); void setMode("light"); setNotice("Switched to light mode."); }}>{tx("Light")}</button>
                <button type="button" className={defaultMode === "dark" ? "btn slim" : "btn ghost slim"} onClick={() => { setDefaultMode("dark"); void setMode("dark"); setNotice("Switched to dark mode."); }}>{tx("Dark")}</button>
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
                  <p className="truncate text-[0.7rem] opacity-75">{industry || data.tenant.sectorLabel}</p>
                </div>
              </div>
              {coverPreview && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={coverPreview} alt="Cover preview" className="h-28 w-full object-cover" />
              )}
              <div className="space-y-3 bg-[var(--surface)] p-4">
                <p className="text-sm text-[var(--muted)]">{welcome || "Welcome to your company workspace."}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="p-3 text-white" style={{ background: primary, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Primary</p><p className="mt-1 text-sm font-bold">Buttons</p></div>
                  <div className="p-3 text-white" style={{ background: accent, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Accent</p><p className="mt-1 text-sm font-bold">Badges</p></div>
                  <div className="p-3 text-white" style={{ background: secondary, borderRadius: radius }}><p className="text-[0.7rem] opacity-90">Secondary</p><p className="mt-1 text-sm font-bold">Headers</p></div>
                </div>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {tab === "profile" && (
        <div className="space-y-4">
          <Panel title="Legal Profile, Contact & Headquarters" icon={<Building2 size={15} />}>
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettingsBundle("Company profile and operational settings saved.");
              }}
            >
              <label className="field-label">Registered Legal Name
                <input className="field" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="e.g. Meridian Commercial Bank Ltd." />
              </label>
              <label className="field-label">Company / Institution Type
                <input className="field" value={orgType} onChange={(e) => setOrgType(e.target.value)} placeholder="e.g. Financial Institution, Corporate Group, University" />
              </label>
              <label className="field-label">Industry / Sector
                <input className="field" value={industry} onChange={(e) => setIndustry(e.target.value)} />
              </label>
              <label className="field-label">Registration / Incorporation Number
                <input className="field" value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="e.g. CS-123456789" />
              </label>
              <label className="field-label">Tax ID / TIN (optional)
                <input className="field" value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="e.g. C0001234567" />
              </label>
              <label className="field-label">Year Founded
                <input className="field" value={foundedYear} onChange={(e) => setFoundedYear(e.target.value)} placeholder="e.g. 2012" />
              </label>
              <label className="field-label">Official Contact Email
                <input className="field" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="info@yourcompany.com" />
              </label>
              <label className="field-label">Official Contact Phone
                <input className="field" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+233 30 000 0000" />
              </label>
              <label className="field-label">Company Website
                <input className="field" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://www.yourcompany.com" />
              </label>
              <label className="field-label">Operating Locations / Countries (comma-separated)
                <input className="field" value={locationsText} onChange={(e) => setLocationsText(e.target.value)} placeholder="Ghana, Nigeria, Kenya" />
              </label>
              <label className="field-label md:col-span-2">Headquarters Street Address
                <input className="field" value={headquartersAddress} onChange={(e) => setHeadquartersAddress(e.target.value)} placeholder="No. 14 Liberation Road, Airport City, Accra" />
              </label>
              <label className="field-label md:col-span-2">Mission Statement / Leadership Vision
                <textarea className="field min-h-[72px]" value={missionStatement} onChange={(e) => setMissionStatement(e.target.value)} placeholder="Describe your organisation's mission and leadership philosophy…" />
              </label>

              <div className="md:col-span-2 mt-2 border-t border-[var(--line)] pt-4">
                <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                  <Clock size={14} /> Regional &amp; Work Schedule Defaults
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="field-label">Operating Currency
                    <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                      {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="field-label">Timezone
                    <select className="field" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                      {TIMEZONES.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
                    </select>
                  </label>
                  <label className="field-label">Working Hours
                    <input className="field" value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} placeholder="08:00 - 17:00" />
                  </label>
                  <label className="field-label">Date Format
                    <select className="field" value={dateFormat} onChange={(e) => setDateFormat(e.target.value as "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD")}>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </label>
                </div>
                <div className="mt-3">
                  <p className="mb-1.5 text-xs font-semibold text-[var(--muted)]">Standard Working Days</p>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAYS.map((day) => {
                      const active = workingDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleWorkDay(day)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                              : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]"
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="md:col-span-2 pt-2">
                <button type="submit" className="btn" disabled={busy}>
                  <Building2 size={15} /> {busy ? "Saving…" : "Save Company Profile & Operations"}
                </button>
              </div>
            </form>
          </Panel>
        </div>
      )}

      {tab === "system" && (
        <div className="space-y-4">
          <Panel title="HR Policies, Governance & Succession Defaults" icon={<SlidersHorizontal size={15} />}>
            <form
              className="grid gap-3 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettingsBundle("HR & Succession governance defaults updated.");
              }}
            >
              <label className="field-label">Start Year
                <input className="field" value={financialYearStart} onChange={(e) => setFinancialYearStart(e.target.value)} placeholder="e.g. January or 01-01" />
              </label>
              <label className="field-label">Active planning period
                <input className="field" value={planningPeriod} onChange={(e) => setPlanningPeriod(e.target.value)} />
              </label>
              <label className="field-label">Final succession plan approver (for branch/regional plans)
                <select className="field" value={approvalOwner} onChange={(e) => setApprovalOwner(e.target.value === "committee" ? "committee" : "executive")}>
                  <option value="executive">Executive management &amp; HR</option>
                  <option value="committee">Succession committee</option>
                </select>
              </label>
              <label className="field-label">Performance &amp; succession review cadence
                <select className="field" value={reviewCadence} onChange={(e) => setReviewCadence(e.target.value as "quarterly" | "biannual" | "annual")}>
                  <option value="quarterly">Quarterly</option>
                  <option value="biannual">Bi-Annual (Every 6 months)</option>
                  <option value="annual">Annual</option>
                </select>
              </label>
              <label className="field-label">Default probation period (days)
                <input className="field" type="number" min={0} max={365} value={probationDays} onChange={(e) => setProbationDays(Number(e.target.value))} />
              </label>
              <label className="field-label">Standard resignation / notice period (days)
                <input className="field" type="number" min={0} max={180} value={noticePeriodDays} onChange={(e) => setNoticePeriodDays(Number(e.target.value))} />
              </label>
              <label className="field-label">Audit &amp; HR record retention (years)
                <input className="field" type="number" min={1} max={25} value={retentionYears} onChange={(e) => setRetentionYears(Number(e.target.value))} />
              </label>
              <div className="md:col-span-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="field-label m-0" htmlFor="setup-assessment-method">Assessment methodology</label>
                  <button
                    type="button"
                    className="btn ghost slim"
                    onClick={() => setShowAddMethod((v) => !v)}
                  >
                    <Plus size={14} /> Add New
                  </button>
                </div>
                <textarea id="setup-assessment-method" className="field" value={assessmentMethod} onChange={(e) => setAssessmentMethod(e.target.value)} />
                {showAddMethod && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--primary)]/30 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-2.5">
                    <input
                      className="field min-w-[200px] flex-1"
                      value={newMethodDraft}
                      onChange={(e) => setNewMethodDraft(e.target.value)}
                      placeholder="Add another assessment method (e.g. 360-degree leadership review)"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          const clean = newMethodDraft.trim();
                          if (clean && !assessmentMethods.includes(clean)) {
                            setAssessmentMethods((prev) => [...prev, clean]);
                          }
                          setNewMethodDraft("");
                          setShowAddMethod(false);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn slim"
                      disabled={!newMethodDraft.trim()}
                      onClick={() => {
                        const clean = newMethodDraft.trim();
                        if (clean && !assessmentMethods.includes(clean)) {
                          setAssessmentMethods((prev) => [...prev, clean]);
                        }
                        setNewMethodDraft("");
                        setShowAddMethod(false);
                      }}
                    >
                      <Plus size={13} /> Add Method
                    </button>
                  </div>
                )}
                {assessmentMethods.filter((m) => m !== assessmentMethod.trim()).length > 0 && (
                  <ul className="space-y-1.5">
                    {assessmentMethods
                      .filter((m) => m !== assessmentMethod.trim())
                      .map((method) => (
                        <li key={method} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                          <span>{method}</span>
                          <button
                            type="button"
                            className="icon-btn text-[var(--muted)] hover:text-[var(--danger)]"
                            onClick={() => setAssessmentMethods((prev) => prev.filter((item) => item !== method))}
                            title="Remove method"
                          >
                            <Trash2 size={13} />
                          </button>
                        </li>
                      ))}
                  </ul>
                )}
              </div>

              {/* Default Readiness Indicators Manager */}
              <div className="md:col-span-2 space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_45%,var(--surface))] p-4">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                    <ShieldCheck size={14} /> Organisation Default Readiness Indicators
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Configure the standard candidate readiness indicators here — they automatically appear pre-loaded whenever you create a new Succession Planning Cycle.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select className="field max-w-[10rem] text-xs" value={newIndCat} onChange={(e) => setNewIndCat(e.target.value as CycleIndicatorCategory)}>
                    <option value="skill">Skill</option>
                    <option value="competency">Competency</option>
                    <option value="qualification">Qualification</option>
                    <option value="experience">Experience</option>
                    <option value="performance">Performance</option>
                    <option value="leadership">Leadership</option>
                  </select>
                  <input
                    className="field w-full min-w-0 flex-1 text-xs sm:min-w-[200px]"
                    value={newIndText}
                    onChange={(e) => setNewIndText(e.target.value)}
                    placeholder="Add standard indicator (e.g. Holds regulatory compliance licence)"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addDefaultIndicator();
                      }
                    }}
                  />
                  <button type="button" className="btn ghost slim" onClick={addDefaultIndicator}>
                    <Plus size={13} /> Add Indicator
                  </button>
                </div>
                <ul className="space-y-1.5">
                  {defaultIndicators.map((ind) => (
                    <li key={ind.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs">
                      <span className="flex items-center gap-2">
                        <span className="pill info capitalize">{ind.category}</span>
                        <span className="font-medium">{ind.label}</span>
                      </span>
                      <button
                        type="button"
                        className="icon-btn grid h-6 w-6"
                        aria-label={`Remove ${ind.label}`}
                        onClick={() => setDefaultIndicators((prev) => prev.filter((item) => item.id !== ind.id))}
                      >
                        <X size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="md:col-span-2 flex flex-wrap gap-2 pt-1">
                <button type="submit" className="btn" disabled={busy}>
                  <SlidersHorizontal size={15} /> {busy ? "Saving…" : "Save HR & Succession Defaults"}
                </button>
                <Link href="/app/workflows" className="btn ghost">
                  Configure Approval Chains &amp; Decision Makers →
                </Link>
              </div>
            </form>
          </Panel>
        </div>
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
                  <Link href="/app/billing" className="btn slim mt-3">Upgrade Plan</Link>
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
                  <label className="field-label w-full min-w-0 flex-1 sm:min-w-[220px]">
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
                    <code className="break-all rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-2.5 py-1 text-xs text-[var(--primary)]">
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
                        <code className="break-all rounded-lg border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-2.5 py-1 text-xs text-[var(--primary)]">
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
