"use client";

import { useState } from "react";
import { resetDemoAction, saveBrandAction, savePrefsAction, saveTermsAction } from "@/lib/actions";
import { LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { contrastRatio, term } from "@/lib/packs";
import { useWorkspace } from "@/components/workspace/state";

const KEYS = ["employee", "manager", "unit", "kpi", "leave", "workspace", "goal"];
const PRESETS = [
  { name: "Hub", primary: "#D76909", accent: "#1F8A4C", secondary: "#172620" },
  { name: "Grove", primary: "#14804A", accent: "#D76909", secondary: "#172620" },
  { name: "Ink", primary: "#172620", accent: "#1F8A4C", secondary: "#D76909" },
];

export function BrandScreen() {
  const { data, setData, user } = useWorkspace();
  const [primary, setPrimary] = useState(data.tenant.brand.primary ?? "#D76909");
  const [accent, setAccent] = useState(data.tenant.brand.accent ?? "#1F8A4C");
  const [secondary, setSecondary] = useState(data.tenant.brand.secondary ?? "#172620");
  const [name, setName] = useState(data.tenant.name);
  const [welcome, setWelcome] = useState(data.tenant.welcome);
  const [radius, setRadius] = useState(data.tenant.brand.radius ?? "18px");
  const [terms, setTerms] = useState<Record<string, string>>({ ...data.tenant.terms });
  const [error, setError] = useState("");
  const [tab, setTab] = useState("look");
  const ratio = contrastRatio(primary, "#FFFFFF");

  async function onLogo(file: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Use a PNG, JPEG or WebP. SVG files are refused.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const logoDataUrl = String(reader.result);
      const result = await saveBrandAction({ primary, accent, secondary, brandName: name, welcome, radius, logoDataUrl });
      if (!result.ok || !result.snapshot) setError(result.error ?? "Could not save the logo.");
      else setData(result.snapshot);
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="console-page">
      <PageHead
        title="Brand studio"
        subtitle="Colours, words, and sign-in links for this institution."
        actions={<button className="btn" onClick={async () => {
          const result = await saveBrandAction({ primary, accent, secondary, brandName: name, welcome, radius });
          if (!result.ok || !result.snapshot) setError(result.error ?? "Could not publish.");
          else { setError(""); setData(result.snapshot); }
        }}>Publish brand</button>}
      />
      <StatTiles items={[
        { label: "Contrast", value: `${ratio.toFixed(1)}:1`, note: ratio < 3 ? "Deepen the primary" : "Readable on white", tone: ratio < 3 ? "amber" : "green" },
        { label: "Corners", value: radius, tone: "blue" },
        { label: "Words", value: String(Object.values(terms).filter((value) => value.trim()).length), tone: "blue" },
        { label: "Sign-in links", value: String(data.users.filter((account) => account.portalCode).length), tone: "green" },
      ]} />
      <LineTabs value={tab} onChange={setTab} tabs={[{ id: "look", label: "Look" }, { id: "words", label: "Words" }, { id: "links", label: "Sign-in links" }]} />
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {tab === "look" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
          <Panel title="Identity">
            <div className="grid gap-3">
              <label className="block text-sm">Name<input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="block text-sm">Welcome<input className="field mt-1" value={welcome} onChange={(e) => setWelcome(e.target.value)} /></label>
              <label className="color-pick text-sm">Primary <input type="color" value={primary} onChange={(e) => setPrimary(e.target.value)} aria-label="Primary colour" /></label>
              <label className="color-pick text-sm">Accent <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Accent colour" /></label>
              <label className="color-pick text-sm">Secondary <input type="color" value={secondary} onChange={(e) => setSecondary(e.target.value)} aria-label="Secondary colour" /></label>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((preset) => (
                  <button key={preset.name} type="button" className="chip cursor-pointer" onClick={() => { setPrimary(preset.primary); setAccent(preset.accent); setSecondary(preset.secondary); }}>{preset.name}</button>
                ))}
              </div>
              <label className="block text-sm">Corner radius
                <input className="mt-1 w-full" type="range" min={0} max={32} value={parseInt(radius, 10) || 0} onChange={(e) => setRadius(`${e.target.value}px`)} />
              </label>
              <label className="block text-sm">Logo<input className="mt-1 block" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) onLogo(file); }} /></label>
              <div className="flex flex-wrap gap-2">
                <button className="btn ghost" onClick={async () => { const result = await savePrefsAction({ mode: "dark" }); if (result.snapshot) setData(result.snapshot); }}>Dark</button>
                <button className="btn ghost" onClick={async () => { const result = await savePrefsAction({ mode: "light" }); if (result.snapshot) setData(result.snapshot); }}>Light</button>
                {(user.role === "institution_admin" || user.role === "super_admin") && (
                  <button className="btn ghost" onClick={async () => { const result = await resetDemoAction(); if (result.snapshot) setData(result.snapshot); }}>Reset sample data</button>
                )}
              </div>
            </div>
          </Panel>
          <Panel title="Preview">
            {data.tenant.brand.logoDataUrl && <img src={data.tenant.brand.logoDataUrl} alt="Institution logo" className="mb-4 h-16 w-16 rounded-2xl object-cover" />}
            <div className="grid grid-cols-3 gap-2" style={{ borderRadius: radius }}>
              <div className="p-3 text-white" style={{ background: primary, borderRadius: radius }}><p className="text-xs">Primary</p><p className="mt-1 text-lg font-bold">Buttons</p></div>
              <div className="p-3 text-white" style={{ background: accent, borderRadius: radius }}><p className="text-xs">Accent</p><p className="mt-1 text-lg font-bold">Healthy</p></div>
              <div className="p-3 text-white" style={{ background: secondary, borderRadius: radius }}><p className="text-xs">Ink</p><p className="mt-1 text-lg font-bold">Type</p></div>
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
          <button className="btn mt-4" onClick={async () => {
            const cleaned = Object.fromEntries(Object.entries(terms).filter(([, value]) => value.trim()));
            const result = await saveTermsAction(cleaned);
            if (result.snapshot) setData(result.snapshot);
          }}>Publish words</button>
        </Panel>
      )}
      {tab === "links" && (
        <Panel title="Personal sign-in links">
          <p className="text-sm text-[var(--muted)]">Each account has one address. Opening it lands on the login page with that username filled in.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {data.users.filter((account) => !account.platformRole).map((account) => (
              <li key={account.id} className="approval-card">
                <span className="font-semibold">{account.displayName}</span>
                <span className="ml-auto text-[var(--primary)]">{account.portalCode ? `/portal/${account.portalCode}` : "pending"}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
