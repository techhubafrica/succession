"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Building2, Check, Copy, Globe2, MapPin, Moon, Network, ShieldCheck, SlidersHorizontal, Sun, UserCheck } from "lucide-react";
import { Face, LineTabs, PageHead } from "@/components/workspace/console";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { AuthenticatorCard } from "@/components/workspace/mfa-card";
import { MailConfigPanel } from "@/components/workspace/mail-config-panel";
import { SubscriptionUpgradePanel } from "@/components/workspace/subscription-screen";
import { LanguageSwitch } from "@/components/language-switch";
import { saveBrandAction, savePrefsAction, updateProfileAction } from "@/lib/actions";
import { can, permissionsFor } from "@/lib/permissions";
import { fullName, resolvePlacement } from "@/lib/scope";
import { useWorkspace } from "@/components/workspace/state";

const DENSITIES = [
  ["compact", "Compact"],
  ["comfortable", "Comfortable"],
  ["spacious", "Spacious"],
] as const;

export function SettingsScreen() {
  const { data, setData, user, pack, copy, tx, mode, setMode, locale, setLocale, activePlan, hasPlanFeature } = useWorkspace();
  const prefs = data.prefs[user.id];
  const density = prefs?.density ?? data.tenant.brand.density ?? "comfortable";
  const account = data.users.find((row) => row.id === user.id);
  const person = data.people.find((row) => row.id === user.personId);
  const placement = useMemo(() => resolvePlacement(data, person, pack), [data, pack, person]);
  const admin = can(user.role, "brand.edit");
  const canConfigureEmail = can(user.role, "mail.manage") || user.role === "institution_admin";
  const [welcome, setWelcome] = useState(data.tenant.welcome);
  const [name, setName] = useState(data.tenant.brand.brandName || data.tenant.name);
  const [displayName, setDisplayName] = useState(account?.displayName ?? user.displayName);
  const [sex, setSex] = useState<"" | "male" | "female">(person?.sex ?? account?.sex ?? "");
  const [phone, setPhone] = useState(person?.phone ?? "");
  const [skillsText, setSkillsText] = useState((person?.skills ?? []).join(", "));
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [desk, setDesk] = useState("look");
  const photo = account?.avatarDataUrl || person?.avatarDataUrl;

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab && ["look", "profile", "security", "email", "billing", "access"].includes(tab)) {
      if ((tab === "email" || tab === "billing") && !canConfigureEmail) return;
      setDesk(tab);
    }
  }, [canConfigureEmail]);

  async function prefsUpdate(next: Parameters<typeof savePrefsAction>[0], label: string) {
    try {
      const result = await savePrefsAction(next);
      if (result.snapshot) {
        setData(result.snapshot);
        setSaved(label);
        setError("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save preferences.");
    }
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Could not read that photo."));
        reader.readAsDataURL(file);
      });
      const result = await updateProfileAction({ avatarDataUrl: dataUrl });
      if (!result.ok || !result.snapshot) {
        setError(result.error ?? "Could not save the photo.");
        setSaved("");
      } else {
        setData(result.snapshot);
        setSaved(copy("ui.saved"));
        setError("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that photo.");
      setSaved("");
    }
  }

  return (
    <div className="console-page studio-page">
      <PageHead icon={<SlidersHorizontal size={22} />} title={copy("ui.settingsTitle")} subtitle={copy("ui.settingsLead")} />
      <FlashBanner tone="success" message={saved} onClose={() => setSaved("")} />
      <FlashBanner tone="error" message={error} onClose={() => setError("")} />
      <LineTabs
        value={desk}
        onChange={setDesk}
        tabs={[
          { id: "look", label: copy("ui.appearance") },
          { id: "profile", label: copy("ui.profile") },
          { id: "security", label: "Security & 2FA" },
          ...(canConfigureEmail ? [{ id: "email", label: "Email & SMTP" }] : []),
          ...(canConfigureEmail ? [{ id: "billing", label: "Subscription & Plans" }] : []),
          { id: "access", label: copy("ui.rolePanel") },
        ]}
      />
      {desk === "look" && (
        <section className="panel space-y-4">
          <h2 className="font-semibold">{copy("ui.appearance")}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={mode === "light" ? "btn slim" : "btn ghost slim"} onClick={() => { void setMode("light"); setSaved(copy("ui.lightOn")); setError(""); }}>
              <Sun size={15} /> {copy("ui.light")}
            </button>
            <button type="button" className={mode === "dark" ? "btn slim" : "btn ghost slim"} onClick={() => { void setMode("dark"); setSaved(copy("ui.darkOn")); setError(""); }}>
              <Moon size={15} /> {copy("ui.dark")}
            </button>
          </div>
          <label className="field-label">{copy("ui.density")}
            <select className="field" value={density} aria-label={copy("ui.density")} onChange={(event) => prefsUpdate({ density: event.target.value as typeof density }, copy("ui.densitySaved"))}>
              {DENSITIES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">{copy("lang.label")}</span>
            <LanguageSwitch
              locale={locale}
              label={copy("lang.label")}
              onChange={async (next) => {
                await setLocale(next);
                setSaved(copy("ui.languageSaved"));
              }}
            />
          </div>
          {saved && <p className="text-sm text-[var(--success)]">{saved}</p>}
        </section>
      )}
      {desk === "profile" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">{copy("ui.profile")}</h2>
          <p className="text-sm text-[var(--muted)]">{copy("ui.profileLead")}</p>
          {user.role !== "super_admin" && (
            <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_50%,var(--surface))] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[var(--primary)]">
                  <MapPin size={13} /> Organisational Placement
                </span>
                {placement.pathText && (
                  <span className="text-xs font-medium text-[var(--muted)]">{placement.pathText}</span>
                )}
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                  <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                    <Building2 size={11} /> Organisation
                  </span>
                  <strong className="mt-0.5 block text-sm font-semibold">{placement.organisation}</strong>
                </div>
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                  <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                    <Globe2 size={11} /> Country
                  </span>
                  <strong className="mt-0.5 block text-sm font-semibold">{placement.country || "Not assigned"}</strong>
                </div>
                {placement.region && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <Network size={11} /> Region
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">{placement.region}</strong>
                  </div>
                )}
                {placement.branch && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <Building2 size={11} /> Branch
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">{placement.branch}</strong>
                  </div>
                )}
                {placement.department && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <Network size={11} /> Department
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">{placement.department}</strong>
                  </div>
                )}
                {placement.team && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <Network size={11} /> Team
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">{placement.team}</strong>
                  </div>
                )}
                {placement.extraLevels.map((lvl) => (
                  <div key={`${lvl.kind}-${lvl.name}`} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <Network size={11} /> {lvl.label}
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">{lvl.name}</strong>
                  </div>
                ))}
                {person && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <UserCheck size={11} /> Position &amp; Staff ID
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">
                      {person.title} <span className="font-mono text-xs text-[var(--muted)]">({person.staffId})</span>
                    </strong>
                  </div>
                )}
                {placement.supervisor && (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
                    <span className="flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <UserCheck size={11} /> Reports To
                    </span>
                    <strong className="mt-0.5 block text-sm font-semibold">
                      {fullName(placement.supervisor)}
                      <span className="block text-xs font-normal text-[var(--muted)]">{placement.supervisor.title}</span>
                    </strong>
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Face name={displayName} src={photo} sex={sex || undefined} size={72} />
            <label className="btn ghost slim">
              {copy("ui.photo")}
              <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void onPhoto(event.target.files?.[0])} />
            </label>
          </div>
          <p className="text-xs text-[var(--muted)]">{copy("ui.photoHint")}</p>
          <form className="grid gap-3" onSubmit={async (event) => {
            event.preventDefault();
            try {
              const result = await updateProfileAction({
                displayName,
                sex,
                phone,
                skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
                currentPassword: currentPassword || undefined,
                nextPassword: nextPassword || undefined,
              });
              if (!result.ok || !result.snapshot) setError(result.error ?? "Could not save the profile.");
              else {
                setData(result.snapshot);
                setCurrentPassword("");
                setNextPassword("");
                setSaved(copy("ui.saved"));
                setError("");
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not save the profile.");
            }
          }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="field-label">{copy("ui.displayName")}
                <input className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required minLength={2} />
              </label>
              <label className="field-label">Sex / Gender
                <select className="field" value={sex} onChange={(event) => setSex(event.target.value as "" | "male" | "female")}>
                  <option value="">Auto-detect from name</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
            </div>
            {person && (
              <>
                <label className="field-label">Phone Number
                  <input className="field" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+233 ..." />
                </label>
                <label className="field-label">Skills (comma-separated)
                  <input className="field" value={skillsText} onChange={(event) => setSkillsText(event.target.value)} placeholder="Customer service, Credit analysis, Leadership" />
                </label>
              </>
            )}
            <label className="field-label">{copy("ui.currentPassword")}
              <input className="field" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="Only required when changing your password" />
            </label>
            <label className="field-label">{copy("ui.newPassword")}
              <input className="field" type="password" autoComplete="new-password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} placeholder="Leave blank to keep current password" />
            </label>
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            <button className="btn" type="submit">{copy("ui.saveProfile")}</button>
          </form>
          <p className="text-sm text-[var(--muted)]">{pack.roleTitles[user.role] ?? user.role} · {account?.email}</p>
          <p className="text-sm text-[var(--muted)]">{copy("ui.username")} {account?.username}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] px-3.5 py-2.5 text-sm">
            <span className="inline-flex items-center gap-2 font-medium">
              <ShieldCheck size={16} className={account?.mfaEnabled ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
              Authenticator verification (2FA):
              <span className={`pill ${account?.mfaEnabled ? "ok" : "wait"}`}>{account?.mfaEnabled ? "Enabled" : "Disabled"}</span>
            </span>
            <button type="button" className="btn ghost slim" onClick={() => setDesk("security")}>
              {account?.mfaEnabled ? "Manage 2FA" : "Set up 2FA"}
            </button>
          </div>
          {account?.portalCode && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{copy("ui.personalLink")}:</span>
              <Link className="break-all font-semibold text-[var(--primary)] hover:underline" href={`/portal/${account.portalCode}`}>/portal/{account.portalCode}</Link>
              <button
                type="button"
                className="btn ghost slim"
                onClick={async () => {
                  await navigator.clipboard.writeText(`${window.location.origin}/portal/${account.portalCode}`);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 1800);
                }}
              >
                {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                {copiedLink ? tx("Copied") : tx("Copy link")}
              </button>
            </div>
          )}
        </section>
      )}
      {desk === "security" && (
        <AuthenticatorCard id="authenticator" />
      )}
      {desk === "email" && canConfigureEmail && (
        hasPlanFeature("institution_email") ? (
          <MailConfigPanel scope="institution" />
        ) : (
          <section className="panel space-y-3 text-center py-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
              Current Plan: {activePlan.name}
            </p>
            <h2 className="text-xl font-bold">Institution Email (SMTP &amp; Quick Gmail)</h2>
            <p className="mx-auto max-w-md text-sm text-[var(--muted)]">
              Custom institution SMTP sending, Quick Gmail setup, and synced IMAP Sent &amp; Received inbox are unlocked on plans that include Institution Email.
            </p>
            <div className="pt-2">
              <Link href="/app/billing" className="btn slim">Upgrade Subscription Plan</Link>
            </div>
          </section>
        )
      )}
      {desk === "billing" && canConfigureEmail && (
        <SubscriptionUpgradePanel compact />
      )}
      {desk === "access" && (<>
      <section className="panel">
        <h2 className="font-semibold">{copy("ui.rolePanel")}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{copy(`ui.duty.${user.role}`)}</p>
        <p className="mt-2 text-sm text-[var(--muted)]">{copy("ui.accessLead")}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {permissionsFor(user.role).map((permission) => (
            <li key={permission} className="chip text-xs">{copy(`perm.${permission}`)}</li>
          ))}
        </ul>
      </section>
      {admin && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="kicker">{copy("ui.institution")}</p>
              <h2 className="mt-1 text-xl font-semibold">Company Setup &amp; White Labelling</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Manage your company brand, colours, logo, system governance, custom subdomain, and white-label DNS records.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/app/company-setup" className="btn slim">Open Company Setup</Link>
              {user.role === "institution_admin" && (
                <Link href="/app/white-label" className="btn ghost slim">White Labelling &amp; DNS</Link>
              )}
            </div>
          </div>
          <label className="field-label">{copy("ui.institutionName")}
            <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field-label">{copy("ui.welcomeLine")}
            <textarea className="field min-h-24" value={welcome} onChange={(event) => setWelcome(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn"
              onClick={async () => {
                try {
                  const result = await saveBrandAction({
                    brandName: name,
                    welcome,
                    primary: data.tenant.brand.primary ?? "#D76909",
                    accent: data.tenant.brand.accent ?? "#1F8A4C",
                    secondary: data.tenant.brand.secondary ?? "#172620",
                  });
                  if (!result.ok || !result.snapshot) setError(result.error ?? "Could not save.");
                  else {
                    setData(result.snapshot);
                    setError("");
                    setSaved(copy("ui.published"));
                  }
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not save.");
                }
              }}
            >{copy("ui.publish")}</button>
          </div>
        </section>
      )}
      </>)}
    </div>
  );
}
