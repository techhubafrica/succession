"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Building2, Check, Globe, Mail, Moon, Sun, UserRound } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { PasswordField } from "@/components/auth/password-field";
import { ShieldMark, useColorMode, useLocale } from "@/components/marketing/chrome";
import { LanguageSwitch } from "@/components/language-switch";
import { registerAction } from "@/lib/actions";
import { SECTOR_GROUPS, searchSectors } from "@/lib/sectors";

const STEPS = [
  { title: "Create your account", body: "Name, work email, username, and a password you can show or hide." },
  { title: "Name the institution", body: "This becomes the company on every invitation and on each employee’s registration form." },
  { title: "Open the workspace", body: "You will land on Invitations, ready to email a private link to each person." },
];

export function RegisterView() {
  const router = useRouter();
  const copy = useLocale();
  const { mode, toggle } = useColorMode();
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState("");
  const [sectorSlug, setSectorSlug] = useState("banking");
  const [org, setOrg] = useState("");
  const [country, setCountry] = useState("");
  const [primary, setPrimary] = useState("#D76909");
  const [accent, setAccent] = useState("#1F8A4C");
  const [logoDataUrl, setLogoDataUrl] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const sector = useMemo(() => searchSectors(query), [query]);
  const chosen = searchSectors("").find((item) => item.slug === sectorSlug);
  const strength = password.length < 8 ? 28 : password.length < 12 ? 64 : 100;

  function onLogoUpload(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Use a PNG, JPEG, or WebP logo.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLogoDataUrl(String(reader.result ?? ""));
      setError("");
    };
    reader.readAsDataURL(file);
  }

  async function finish() {
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setPending(true);
    setError("");
    const result = await registerAction({
      org,
      country,
      sectorSlug,
      adminName: name,
      email,
      username,
      password,
      primary,
      accent,
      logoDataUrl: logoDataUrl || undefined,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create the account.");
      return;
    }
    router.push("/app");
    router.refresh();
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={{ primary, accent: "#1F8A4C" }} className="auth-stage">
      <div className="auth-card hero-in">
        <aside className="auth-aside">
          <Link href="/" className="mb-8 flex items-center gap-2 text-white">
            <ShieldMark className="h-8 w-8" />
            <span className="display text-2xl">Aegis</span>
          </Link>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">Account creation</p>
          <ol className="mt-6 space-y-4">
            {STEPS.map((item, index) => (
              <li key={item.title} className="flex gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold" style={{ background: index <= step ? "#fff" : "rgba(255,255,255,0.2)", color: index <= step ? "#d76909" : "#fff" }}>
                  {index < step ? <Check size={14} /> : index + 1}
                </span>
                <span>
                  <span className="block font-semibold">{item.title}</span>
                  <span className="mt-1 block text-sm text-white/80">{item.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </aside>
        <div className="auth-form">
          <div className="mb-6 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[var(--muted)]">Step {step + 1} of {STEPS.length}</p>
            <span className="flex items-center gap-2">
              <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
              <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
            </span>
          </div>
          <h1 className="display text-4xl">{STEPS[step].title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{STEPS[step].body}</p>
          <div className="meter mt-5" aria-hidden>
            <span style={{ width: `${((step + 1) / STEPS.length) * 100}%`, background: "var(--primary)" }} />
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="mt-6 grid gap-3">
              {step === 0 && (
                <>
                  <label className="field-label icon-field">Your name
                    <UserRound size={16} />
                    <input className="field" required value={name} autoComplete="name" placeholder="Ama Mensah" onChange={(event) => setName(event.target.value)} />
                  </label>
                  <label className="field-label icon-field">Work email
                    <Mail size={16} />
                    <input className="field" required type="email" value={email} autoComplete="email" placeholder="ama@company.com" onChange={(event) => setEmail(event.target.value)} />
                  </label>
                  <label className="field-label icon-field">Username
                    <UserRound size={16} />
                    <input className="field" required minLength={3} value={username} autoComplete="username" placeholder="ama.mensah" onChange={(event) => setUsername(event.target.value)} />
                  </label>
                  <PasswordField label="Password" value={password} autoComplete="new-password" required onChange={setPassword} />
                  <PasswordField label="Confirm password" value={confirm} autoComplete="new-password" required onChange={setConfirm} />
                  <div>
                    <p className="text-xs text-[var(--muted)]">Password strength: {password.length < 8 ? "too short" : password.length < 12 ? "workable" : "strong"}</p>
                    <div className="meter mt-2"><span style={{ width: `${password ? strength : 0}%`, background: strength < 40 ? "var(--danger)" : strength < 80 ? "var(--warning)" : "var(--success)" }} /></div>
                  </div>
                  {password && confirm && password !== confirm && <p className="text-sm text-[var(--danger)]">The two passwords do not match.</p>}
                  <button className="btn" type="button" disabled={!name || !email.includes("@") || username.trim().length < 3 || password.length < 8 || password !== confirm} onClick={() => setStep(1)}>Continue</button>
                </>
              )}
              {step === 1 && (
                <>
                  <label className="field-label icon-field">Institution name
                    <Building2 size={16} />
                    <input className="field" required value={org} placeholder="Northwind Mutual" onChange={(event) => setOrg(event.target.value)} />
                  </label>
                  <label className="field-label icon-field">Country
                    <Globe size={16} />
                    <input className="field" required value={country} placeholder="Ghana" onChange={(event) => setCountry(event.target.value)} />
                  </label>
                  <label className="field-label">Sector
                    <input className="field" value={query} placeholder="Search: bank, school, hospital" onChange={(event) => setQuery(event.target.value)} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {SECTOR_GROUPS.slice(0, 6).map((group) => (
                      <button key={group} className="chip cursor-pointer text-xs" type="button" onClick={() => setQuery(group)}>{group}</button>
                    ))}
                  </div>
                  <div className="grid max-h-40 gap-2 overflow-auto sm:grid-cols-2">
                    {(sector.length ? sector : searchSectors("")).slice(0, 6).map((item) => (
                      <button key={item.slug} type="button" className="rounded-2xl border p-3 text-left" style={{ borderColor: item.slug === sectorSlug ? "var(--primary)" : "var(--line)", background: item.slug === sectorSlug ? "color-mix(in oklab, var(--primary) 16%, var(--surface))" : "var(--surface)" }} onClick={() => setSectorSlug(item.slug)}>
                        <span className="text-xs text-[var(--muted)]">{item.group}</span>
                        <span className="mt-1 block font-semibold">{item.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="field-label">Primary colour
                      <input type="color" value={primary} aria-label="Institution primary colour" onChange={(event) => setPrimary(event.target.value)} />
                    </label>
                    <label className="field-label">Accent colour
                      <input type="color" value={accent} aria-label="Institution accent colour" onChange={(event) => setAccent(event.target.value)} />
                    </label>
                  </div>
                  <label className="field-label">Organisation logo (optional)
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="field" onChange={(event) => onLogoUpload(event.target.files?.[0])} />
                  </label>
                  {logoDataUrl && (
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logoDataUrl} alt={org || "Organisation logo"} className="h-12 w-12 rounded-xl object-cover ring-1 ring-black/10" />
                      <button type="button" className="btn ghost slim" onClick={() => setLogoDataUrl("")}>Remove logo</button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button className="btn ghost" type="button" onClick={() => setStep(0)}>Back</button>
                    <button className="btn" type="button" disabled={!org.trim() || !country.trim()} onClick={() => setStep(2)}>Continue</button>
                  </div>
                </>
              )}
              {step === 2 && (
                <>
                  <dl className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm">
                    <div><dt className="text-[var(--muted)]">Institution</dt><dd className="font-semibold">{org} · {country}</dd></div>
                    <div><dt className="text-[var(--muted)]">Sector</dt><dd className="font-semibold">{chosen?.name ?? sectorSlug}</dd></div>
                    <div><dt className="text-[var(--muted)]">Admin</dt><dd className="font-semibold">{name} · {email}</dd></div>
                    <div><dt className="text-[var(--muted)]">Username</dt><dd className="font-semibold">{username}</dd></div>
                  </dl>
                  <p className="text-sm leading-relaxed text-[var(--muted)]">After this account opens, go to Invitations. Paste employee emails, then email each person their link. When they register, they join {org} and you can see who is still waiting.</p>
                  {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}
                  <div className="flex gap-2">
                    <button className="btn ghost" type="button" onClick={() => setStep(1)}>Back</button>
                    <button className="btn" type="button" disabled={pending} onClick={() => void finish()}>{pending ? "Creating the account…" : "Create account"}</button>
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
          <p className="mt-6 text-sm text-[var(--muted)]">Already have an account? <Link href="/login" className="font-semibold text-[var(--primary)]">Sign in</Link></p>
        </div>
      </div>
    </ThemeScope>
  );
}
