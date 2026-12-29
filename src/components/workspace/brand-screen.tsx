"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Palette, Sparkles, Trash2 } from "lucide-react";
import { saveBrandAction, saveTermsAction } from "@/lib/actions";
import { optimizeImageFileToDataUrl } from "@/lib/image-client";
import { LineTabs, PageHead, Panel, StatTiles, initials } from "@/components/workspace/console";
import { ExportMenu } from "@/components/workspace/export-menu";
import { contrastRatio, term } from "@/lib/packs";
import { ROLE_DISPLAY, orgPortalCodeFor } from "@/lib/portal";
import { useWorkspace } from "@/components/workspace/state";
import type { ColorMode, Density } from "@/lib/types";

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
  { label: "Plus Jakarta Sans", value: "var(--font-jakarta)" },
  { label: "Space Grotesk", value: "var(--font-grotesk)" },
  { label: "Outfit", value: "var(--font-outfit)" },
  { label: "IBM Plex Sans", value: "var(--font-plex)" },
  { label: "Nunito", value: "var(--font-nunito)" },
  { label: "Fraunces (Editorial)", value: "var(--font-fraunces)" },
];

export function BrandScreen() {
  const { data, setData, setMode, orgName, orgLogo, orgCover, tx } = useWorkspace();
  const [primary, setPrimary] = useState(data.tenant.brand.primary ?? "#D76909");
  const [accent, setAccent] = useState(data.tenant.brand.accent ?? "#11924D");
  const [secondary, setSecondary] = useState(data.tenant.brand.secondary ?? "#0E7A40");
  const [sidebarColor, setSidebarColor] = useState(data.tenant.brand.sidebarColor ?? "#0E7A40");
  const [name, setName] = useState(data.tenant.brand.brandName || data.tenant.name);
  const [welcome, setWelcome] = useState(data.tenant.welcome);
  const [radius, setRadius] = useState(data.tenant.brand.radius ?? "16px");
  const [fontDisplay, setFontDisplay] = useState(data.tenant.brand.fontDisplay ?? "var(--font-jakarta)");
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
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const [tab, setTab] = useState("look");
  const ratio = contrastRatio(primary, "#FFFFFF");

  async function publishBrand(overrides?: { logoDataUrl?: string; coverDataUrl?: string }) {
    setBusy(true);
    setError("");
    setNotice("");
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
      ...(nextLogo !== undefined ? { logoDataUrl: nextLogo } : {}),
      ...(nextCover !== undefined ? { coverDataUrl: nextCover } : {}),
    });
    setBusy(false);
    if (!result.ok || !result.snapshot) {
      if (overrides?.logoDataUrl !== undefined) setLogoPreview(orgLogo ?? "");
      if (overrides?.coverDataUrl !== undefined) setCoverPreview(orgCover ?? "");
      setError(result.error ?? "Could not publish brand settings.");
    } else {
      setData(result.snapshot);
      setNotice(`Brand published! All users in ${result.snapshot.tenant.brand.brandName || result.snapshot.tenant.name} now see these changes.`);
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
      setError(err instanceof Error ? err.message : "Use a PNG, JPEG or WebP. SVG files are refused.");
    }
  }

  const orgAccounts = data.users.filter((account) => {
    if (account.platformRole || account.blocked) return false;
    if (account.joinApprovalStatus === "pending" || account.joinApprovalStatus === "rejected") return false;
    if (account.personId) {
      const linked = data.people.find((p) => p.id === account.personId);
      if (linked?.status === "separated") return false;
    }
    return true;
  });

  return (
    <div className="console-page">
      <PageHead
        icon={<Palette size={22} />}
        title="Brand studio"
        subtitle="Customise colours, logo, name, typography, and personal sign-in links for every user in your organisation."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {tab === "links" && (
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
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void publishBrand()}
            >
              <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Publish brand")}
            </button>
          </div>
        )}
      />
      <StatTiles items={[
        { label: "Contrast", value: `${ratio.toFixed(1)}:1`, note: ratio < 3 ? "Deepen the primary" : "Readable on white", tone: ratio < 3 ? "amber" : "green" },
        { label: "Corners", value: radius, tone: "blue" },
        { label: "Words", value: String(Object.values(terms).filter((value) => value.trim()).length), tone: "blue" },
        { label: "Sign-in links", value: String(orgAccounts.filter((account) => account.portalCode).length), tone: "green" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "look", label: "Look" }, { id: "words", label: "Words" }, { id: "links", label: "Sign-in links" }]} />
      {error && <p className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {notice && <p className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/10 px-4 py-2.5 text-sm font-medium text-[var(--success)]" role="status">{notice}</p>}
      {tab === "look" && (
        <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <Panel title="Identity">
            <div className="grid gap-3">
              <label className="field-label">Organisation name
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
                  <label className="block text-sm font-medium">Organisation logo
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void handleImageUpload(file, "logo"); }} />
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
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void handleImageUpload(file, "cover"); }} />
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
                  <Sparkles size={15} /> {busy ? tx("Publishing…") : tx("Publish brand")}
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
          <Panel title="Preview">
            <p className="mb-3 text-xs text-[var(--muted)]">Live preview of how your sidebar and dashboard will look for every user in {name || orgName}.</p>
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
                <p className="text-sm text-[var(--muted)]">{welcome || "Welcome to your organisation dashboard."}</p>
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
      {tab === "words" && (
        <Panel title="Words this institution uses">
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
            onClick={async () => {
              setError("");
              setNotice("");
              const cleaned = Object.fromEntries(Object.entries(terms).filter(([, value]) => value.trim()));
              const result = await saveTermsAction(cleaned);
              if (!result.ok || !result.snapshot) setError(result.error ?? "Could not publish words.");
              else {
                setData(result.snapshot);
                setNotice("Custom terminology published across the workspace.");
              }
            }}
          >{tx("Publish words")}</button>
        </Panel>
      )}
      {tab === "links" && (
        <div className="space-y-4">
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

          <Panel title="Personal sign-in links">
            <p className="text-sm text-[var(--muted)]">
              Every account has a unique sign-in URL containing {orgName} and the person&apos;s name. Opening it welcomes the user and takes them straight to their dashboard after signing in.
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
