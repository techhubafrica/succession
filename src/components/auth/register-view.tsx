"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  Layers,
  Lock,
  Mail,
  Moon,
  Pencil,
  Phone,
  ShieldCheck,
  Sun,
  Upload,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { PasswordField } from "@/components/auth/password-field";
import { ShieldMark, useColorMode, useLocale } from "@/components/marketing/chrome";
import { LanguageSwitch } from "@/components/language-switch";
import type { PublicOrgSummary } from "@/lib/actions";
import type { PersonalAccountCategory, Role } from "@/lib/types";
import { SECTORS, SECTOR_GROUPS, sectorBySlug } from "@/lib/sectors";

const SYSTEM_AUTH_BRAND = {
  primary: "#D76909",
  accent: "#1F8A4C",
  secondary: "#172620",
};

const ORG_SIZES = ["1–50", "51–200", "201–500", "500+"] as const;
const CUSTOM_SECTOR_VALUE = "__custom__";

type AccountType = "institution" | "personal";

const PERSONAL_CATEGORIES: { id: PersonalAccountCategory; label: string; hint: string }[] = [
  { id: "employee", label: "Employee of a Company", hint: "Join your employer or auto-link on import" },
  { id: "consultant", label: "Consultant / Contractor", hint: "Work with an organisation team" },
  { id: "job_seeker", label: "Student / Trainee", hint: "Track readiness & career path" },
  { id: "individual", label: "Other / Individual", hint: "Personal career & profile account" },
];

const PERSONAL_ROLE_OPTIONS: { value: "" | Role; label: string }[] = [
  { value: "", label: "Not specified / Standard Employee (optional)" },
  { value: "employee", label: "Employee / Staff" },
  { value: "supervisor", label: "Supervisor / Team Lead" },
  { value: "branch_manager", label: "Branch / Unit Manager" },
  { value: "hr", label: "HR Officer" },
  { value: "regional_director", label: "Regional Director" },
  { value: "auditor", label: "Auditor" },
];

function orgInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "OR";
}

function SectorDropdown({
  value,
  customValue,
  onChange,
  onCustomChange,
  optional = false,
}: {
  value: string;
  customValue: string;
  onChange: (next: string) => void;
  onCustomChange: (next: string) => void;
  optional?: boolean;
}) {
  const grouped = useMemo(
    () =>
      SECTOR_GROUPS.filter((g) => g !== "Other").map((group) => ({
        group,
        items: SECTORS.filter((s) => s.group === group),
      })),
    [],
  );

  return (
    <div className="space-y-2.5">
      <label className="field-label">
        <span>
          Industry / Sector{" "}
          {optional && <span className="font-normal text-[var(--muted)]">(optional)</span>}
        </span>
        <span className="leading-icon-wrap">
          <span className="leading-icon" aria-hidden>
            <Layers size={16} />
          </span>
          <select
            className="field leading-icon-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Industry or sector"
          >
            {grouped.map(({ group, items }) => (
              <optgroup key={group} label={group}>
                {items.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ))}
            <optgroup label="Not listed">
              <option value={CUSTOM_SECTOR_VALUE}>Other — Type my industry / sector manually…</option>
            </optgroup>
          </select>
        </span>
      </label>

      <AnimatePresence initial={false}>
        {value === CUSTOM_SECTOR_VALUE && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <label className="field-label">
              Enter your industry / sector
              <span className="leading-icon-wrap">
                <span className="leading-icon" aria-hidden>
                  <Pencil size={15} />
                </span>
                <input
                  className="field leading-icon-input"
                  required
                  autoFocus
                  value={customValue}
                  placeholder="e.g., Renewable Microgrids, Maritime Services, Agritech"
                  onChange={(e) => onCustomChange(e.target.value)}
                />
              </span>
            </label>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function RegisterView({ existingOrgs = [] }: { existingOrgs?: PublicOrgSummary[] }) {
  const router = useRouter();
  const copy = useLocale();
  const { mode, toggle } = useColorMode();

  const [accountType, setAccountType] = useState<AccountType>("institution");
  const [step, setStep] = useState(0);

  // Institution / workspace fields
  const [org, setOrg] = useState("");
  const [country, setCountry] = useState("");
  const [size, setSize] = useState<string>("51–200");
  const [phone, setPhone] = useState("");
  const [sectorSlug, setSectorSlug] = useState("banking");
  const [customSector, setCustomSector] = useState("");
  const [primary, setPrimary] = useState("#D76909");
  const [accent, setAccent] = useState("#11924D");
  const [logoDataUrl, setLogoDataUrl] = useState("");

  // Personal account category & optional role + join existing company autocomplete state
  const [personalCategory, setPersonalCategory] = useState<PersonalAccountCategory>("employee");
  const [personalRole, setPersonalRole] = useState<"" | Role>("");
  const [orgCatalog, setOrgCatalog] = useState<PublicOrgSummary[]>(existingOrgs);
  const [selectedExistingOrg, setSelectedExistingOrg] = useState<PublicOrgSummary | null>(null);
  const [orgPopupOpen, setOrgPopupOpen] = useState(false);
  const orgComboRef = useRef<HTMLDivElement>(null);

  // Credentials & contact fields
  const [name, setName] = useState("");
  const [sex, setSex] = useState<"" | "male" | "female">("");
  const [jobTitle, setJobTitle] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [importLater, setImportLater] = useState(true);

  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const strength = password.length < 8 ? 28 : password.length < 12 ? 64 : 100;

  const resolvedSectorLabel =
    sectorSlug === CUSTOM_SECTOR_VALUE
      ? customSector.trim() || "Custom sector"
      : sectorBySlug(sectorSlug)?.name ?? sectorSlug;

  // Live search registered organisations when personal user types in optional Company/Institution box
  useEffect(() => {
    if (accountType !== "personal" || selectedExistingOrg) return;
    const trimmed = org.trim();
    const timer = window.setTimeout(() => {
      void fetch(`/api/public/orgs?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (Array.isArray(json?.orgs)) setOrgCatalog(json.orgs);
        })
        .catch(() => undefined);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [accountType, org, selectedExistingOrg]);

  // Close autocomplete popup on outside click
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (orgComboRef.current && !orgComboRef.current.contains(event.target as Node)) {
        setOrgPopupOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const matchingOrgs = useMemo(() => {
    const q = org.trim().toLowerCase();
    const pool = orgCatalog.length > 0 ? orgCatalog : existingOrgs;
    if (!q) return pool.slice(0, 6);
    return pool
      .filter((item) => `${item.name} ${item.industry} ${item.country}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [existingOrgs, org, orgCatalog]);

  const steps = useMemo(
    () =>
      accountType === "institution"
        ? [
            {
              icon: Building2,
              title: "Institution Profile",
              body: "Register your company or institution name, country, industry sector, and workforce size.",
            },
            {
              icon: Lock,
              title: "Workspace Admin Access",
              body: "Create the organisation's sign-in credentials and choose employee import mode.",
            },
            {
              icon: FileSpreadsheet,
              title: "Review & Choose Plan",
              body: "Verify your institution details, then pick a subscription plan before opening your dashboard.",
            },
          ]
        : [
            {
              icon: UserRound,
              title: "Your Account Details",
              body: "Set up your full name, role, work email, username, and password.",
            },
            {
              icon: Building2,
              title: "Company / Institution",
              body: "Optional — start typing to join an existing registered company, or create your own workspace.",
            },
            {
              icon: ShieldCheck,
              title: selectedExistingOrg ? "Review & Request Approval" : "Review & Continue to Plan",
              body: selectedExistingOrg
                ? `Confirm your details to request membership at ${selectedExistingOrg.name}. Their administrator will review and approve your access before unlocking your dashboard.`
                : "Confirm your account details, then choose your subscription plan to enter your dashboard.",
            },
          ],
    [accountType, selectedExistingOrg],
  );

  function switchAccountType(next: AccountType) {
    setAccountType(next);
    setImportLater(next === "institution");
    setSelectedExistingOrg(null);
    setOrgPopupOpen(false);
    setStep(0);
    setError("");
  }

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

  const sectorValid = sectorSlug !== CUSTOM_SECTOR_VALUE || customSector.trim().length >= 2;
  const institutionStep0Valid = org.trim().length >= 2 && country.trim().length >= 2 && email.includes("@") && sectorValid;
  const institutionStep1Valid = username.trim().length >= 3 && password.length >= 8 && password === confirm;

  const personalStep0Valid =
    name.trim().length >= 2 && email.includes("@") && username.trim().length >= 3 && password.length >= 8 && password === confirm;
  // For Personal Step 1: company is optional! If joining existing org, valid right away. If typing a new company, sector must be valid.
  const personalStep1Valid = selectedExistingOrg ? true : sectorValid;

  async function finish(destination: "/app" | "/app/people" = "/app") {
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          accountType,
          personalCategory: accountType === "personal" ? personalCategory : undefined,
          personalRole: accountType === "personal" && personalRole ? personalRole : undefined,
          importLater: accountType === "institution" ? importLater : false,
          joinOrgId: accountType === "personal" && selectedExistingOrg ? selectedExistingOrg.id : undefined,
          org: selectedExistingOrg ? selectedExistingOrg.name : org,
          country: selectedExistingOrg ? selectedExistingOrg.country : country,
          size,
          phone,
          sectorSlug,
          customSector: sectorSlug === CUSTOM_SECTOR_VALUE ? customSector.trim() : undefined,
          adminName: name.trim() || `${org.trim()} Admin`,
          sex: sex || undefined,
          jobTitle: jobTitle.trim() || undefined,
          email,
          username,
          password,
          primary,
          accent,
          logoDataUrl: logoDataUrl || undefined,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.ok) {
        setError(result?.error ?? "Could not create the account.");
        setPending(false);
        return;
      }
      if (result.requiresSubscription) {
        const chosenPlan =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("plan")?.trim() ?? ""
            : "";
        const qp = new URLSearchParams();
        if (chosenPlan) qp.set("plan", chosenPlan);
        if (destination === "/app/people") qp.set("next", "/app/people");
        const queryStr = qp.toString();
        const nextUrl = queryStr ? `/subscribe?${queryStr}` : "/subscribe";
        window.location.assign(nextUrl);
        return;
      }
      router.push(destination);
      router.refresh();
    } catch {
      setError("Could not reach the registration service. Please try again.");
      setPending(false);
    }
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={SYSTEM_AUTH_BRAND} className="auth-stage">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="auth-card platform-auth-card"
      >
        {/* Left Dark Architectural Aside — identical design system to Platform Admin Login */}
        <aside className="platform-auth-aside">
          <div className="platform-auth-grid" aria-hidden />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center gap-3 text-white">
              <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/20 shadow-lg">
                <ShieldMark className="h-11 w-11 rounded-2xl" />
              </div>
              <div className="leading-none">
                <span className="display block text-lg leading-tight text-white">Workforce Development &amp; Continuity</span>
                <span className="mt-1 block text-[0.62rem] font-bold uppercase tracking-[0.2em] text-[#C4F2DE]">
                  {accountType === "institution" ? "Institution Onboarding" : "Personal Account"}
                </span>
              </div>
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/90">
              {accountType === "institution" ? <Building2 size={11} /> : <UserRound size={11} />}
              {accountType === "institution" ? "Company" : "Personal"}
            </span>
          </div>

          <div className="relative z-10 my-auto py-8">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F4A657]">
              {accountType === "institution" ? "Company & Institution Setup" : "Personal Account Setup"}
            </p>
            <h2 className="display mt-3 text-4xl leading-[1.02] text-white sm:text-[2.55rem]">
              {accountType === "institution"
                ? "Launch your institution in minutes."
                : selectedExistingOrg
                  ? `Join ${selectedExistingOrg.name}.`
                  : "Join your company or start solo."}
            </h2>
            <p className="mt-3.5 max-w-sm text-sm leading-relaxed text-white/80">
              {accountType === "institution"
                ? "Register your company or institution first without adding personal employee profiles. Bulk-import your workforce via CSV, Excel, or Word tables whenever ready."
                : "Already working at a registered company on Workforce Development & Continuity? Type your company name on step 2 to join directly and alert your administrator — or create your own workspace."}
            </p>

            <ol className="mt-7 space-y-3">
              {steps.map((item, index) => {
                const Icon = item.icon;
                const done = index < step;
                const active = index === step;
                return (
                  <li
                    key={item.title}
                    className={`flex items-start gap-3 rounded-2xl border p-3 backdrop-blur-sm transition ${
                      active
                        ? "border-[#F4A657]/55 bg-white/[0.11] shadow-lg"
                        : "border-white/10 bg-white/[0.05]"
                    }`}
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold ring-1 ${
                        done
                          ? "bg-[#1F8A4C]/35 text-[#C4F2DE] ring-[#1F8A4C]/60"
                          : active
                            ? "bg-[#D76909]/35 text-[#F7B977] ring-[#D76909]/55"
                            : "bg-white/10 text-white/70 ring-white/15"
                      }`}
                    >
                      {done ? <Check size={15} /> : <Icon size={15} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">
                        Step {index + 1} · {item.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-white/70">{item.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-4 text-xs text-white/65">
            <Link href="/" className="transition hover:text-white">
              ← Return to Home
            </Link>
            <Link href="/login" className="font-semibold text-[#C4F2DE] transition hover:text-white">
              Sign in to workspace →
            </Link>
          </div>
        </aside>

        {/* Right Form Pane */}
        <div className="auth-form flex flex-col justify-between">
          <div>
            <div className="mb-6 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Link href="/" className="flex items-center gap-2 lg:hidden">
                  <ShieldMark className="h-8 w-8" />
                  <span className="display text-sm font-bold leading-tight">Workforce Development &amp; Continuity</span>
                </Link>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                  <ShieldCheck size={12} /> Step {step + 1} of {steps.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
                <button
                  type="button"
                  className="icon-btn grid"
                  aria-label="Toggle colour mode"
                  onClick={toggle}
                >
                  {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </div>
            </div>

            {/* Account Type Selector (Company / Institution vs Personal) */}
            <div className="mb-5 grid grid-cols-2 gap-2 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_65%,var(--surface))] p-1.5">
              <button
                type="button"
                onClick={() => switchAccountType("institution")}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                  accountType === "institution"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm ring-1 ring-[var(--primary)]/40"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                    accountType === "institution"
                      ? "bg-[var(--primary)]/15 text-[var(--primary)]"
                      : "bg-[var(--line)]/60 text-[var(--muted)]"
                  }`}
                >
                  <Building2 size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold">Company / Institution</span>
                  <span className="block truncate text-[0.68rem] text-[var(--muted)]">Import employees later</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => switchAccountType("personal")}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                  accountType === "personal"
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm ring-1 ring-[var(--primary)]/40"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                    accountType === "personal"
                      ? "bg-[var(--primary)]/15 text-[var(--primary)]"
                      : "bg-[var(--line)]/60 text-[var(--muted)]"
                  }`}
                >
                  <UserRound size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold">Personal Account</span>
                  <span className="block truncate text-[0.68rem] text-[var(--muted)]">Join a company or solo</span>
                </span>
              </button>
            </div>

            <h1 className="display text-3xl sm:text-4xl">{steps[step].title}</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{steps[step].body}</p>

            <div className="meter mt-4" aria-hidden>
              <span style={{ width: `${((step + 1) / steps.length) * 100}%`, background: "var(--primary)" }} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${accountType}-${step}`}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.22 }}
                className="mt-5 space-y-3.5"
              >
                {/* ==================== INSTITUTION FLOW ==================== */}
                {accountType === "institution" && step === 0 && (
                  <>
                    <label className="field-label">
                      Company / Institution Name
                      <span className="leading-icon-wrap">
                        <span className="leading-icon" aria-hidden><Building2 size={16} /></span>
                        <input
                          className="field leading-icon-input"
                          required
                          autoFocus
                          value={org}
                          placeholder="e.g., Meridian Bank, Accra General Hospital"
                          onChange={(e) => { setOrg(e.target.value); setError(""); }}
                        />
                      </span>
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Official Institution Email
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Mail size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            placeholder="hr@institution.org"
                            onChange={(e) => { setEmail(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>

                      <label className="field-label">
                        Country / Headquarters
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Globe size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            required
                            value={country}
                            placeholder="Ghana"
                            onChange={(e) => { setCountry(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Workforce Size
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Users size={16} /></span>
                          <select
                            className="field leading-icon-input"
                            value={size}
                            onChange={(e) => setSize(e.target.value)}
                          >
                            {ORG_SIZES.map((s) => (
                              <option key={s} value={s}>{s} employees</option>
                            ))}
                          </select>
                        </span>
                      </label>

                      <label className="field-label">
                        Contact Phone <span className="font-normal text-[var(--muted)]">(optional)</span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Phone size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            value={phone}
                            placeholder="+233 30 000 0000"
                            onChange={(e) => setPhone(e.target.value)}
                          />
                        </span>
                      </label>
                    </div>

                    <SectorDropdown
                      value={sectorSlug}
                      customValue={customSector}
                      onChange={(next) => { setSectorSlug(next); setError(""); }}
                      onCustomChange={(next) => { setCustomSector(next); setError(""); }}
                    />

                    <button
                      className="btn mt-1 w-full"
                      type="button"
                      disabled={!institutionStep0Valid}
                      onClick={() => setStep(1)}
                    >
                      Continue to Admin Credentials <ArrowRight size={15} />
                    </button>
                  </>
                )}

                {accountType === "institution" && step === 1 && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Workspace Username
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><UserRound size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            required
                            minLength={3}
                            autoFocus
                            autoComplete="username"
                            value={username}
                            placeholder="e.g., meridian.admin"
                            onChange={(e) => { setUsername(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>

                      <label className="field-label">
                        Primary Admin Label <span className="font-normal text-[var(--muted)]">(optional)</span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Briefcase size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            value={name}
                            placeholder={`${org.trim() || "Company"} Admin`}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </span>
                      </label>
                    </div>

                    <label className="field-label">
                      Admin Gender / Sex <span className="font-normal text-[var(--muted)]">(optional — matches your default profile portrait)</span>
                      <span className="leading-icon-wrap">
                        <span className="leading-icon" aria-hidden><UserRound size={16} /></span>
                        <select
                          className="field leading-icon-input"
                          value={sex}
                          onChange={(e) => setSex(e.target.value as "" | "male" | "female")}
                        >
                          <option value="">Auto-detect from name (optional)</option>
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                        </select>
                      </span>
                    </label>

                    <PasswordField
                      label="Password"
                      value={password}
                      autoComplete="new-password"
                      required
                      onChange={(val) => { setPassword(val); setError(""); }}
                    />
                    <PasswordField
                      label="Confirm password"
                      value={confirm}
                      autoComplete="new-password"
                      required
                      onChange={(val) => { setConfirm(val); setError(""); }}
                    />
                    <div>
                      <p className="text-xs text-[var(--muted)]">
                        Password strength:{" "}
                        <strong className="text-[var(--ink)]">
                          {password.length < 8 ? "too short (min 8 chars)" : password.length < 12 ? "workable" : "strong"}
                        </strong>
                      </p>
                      <div className="meter mt-1.5">
                        <span
                          style={{
                            width: `${password ? strength : 0}%`,
                            background: strength < 40 ? "var(--danger)" : strength < 80 ? "var(--warning)" : "var(--success)",
                          }}
                        />
                      </div>
                    </div>
                    {password && confirm && password !== confirm && (
                      <p className="text-xs font-medium text-[var(--danger)]">The two passwords do not match.</p>
                    )}

                    {/* Employee import preference */}
                    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--primary)_6%,var(--surface))] p-3.5 text-xs">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--primary)]"
                        checked={importLater}
                        onChange={(e) => setImportLater(e.target.checked)}
                      />
                      <span>
                        <strong className="block text-[var(--ink)]">Start with an empty employee directory (import employees later)</strong>
                        <span className="mt-0.5 block leading-relaxed text-[var(--muted)]">
                          Recommended for companies &amp; institutions. You will sign in as the institution administrator and can bulk-import staff via CSV, Excel, or Word tables immediately after setup.
                        </span>
                      </span>
                    </label>

                    {/* Optional institution branding */}
                    <div className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:grid-cols-[1fr_auto_auto]">
                      <label className="field-label">
                        <span className="inline-flex items-center gap-1.5"><Upload size={13} /> Institution Logo (optional)</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="field !py-1.5 !text-xs"
                          onChange={(e) => onLogoUpload(e.target.files?.[0])}
                        />
                      </label>
                      <label className="field-label">
                        Primary
                        <input type="color" value={primary} aria-label="Primary colour" onChange={(e) => setPrimary(e.target.value)} />
                      </label>
                      <label className="field-label">
                        Accent
                        <input type="color" value={accent} aria-label="Accent colour" onChange={(e) => setAccent(e.target.value)} />
                      </label>
                      {logoDataUrl && (
                        <div className="flex items-center gap-3 sm:col-span-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={logoDataUrl} alt={org || "Institution logo"} className="h-10 w-10 rounded-xl object-cover ring-1 ring-black/10" />
                          <button type="button" className="text-xs font-semibold text-[var(--danger)] hover:underline" onClick={() => setLogoDataUrl("")}>
                            Remove logo
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button className="btn ghost" type="button" onClick={() => setStep(0)}>
                        <ArrowLeft size={14} /> Back
                      </button>
                      <button className="btn flex-1" type="button" disabled={!institutionStep1Valid} onClick={() => setStep(2)}>
                        Review Institution Setup <ArrowRight size={15} />
                      </button>
                    </div>
                  </>
                )}

                {accountType === "institution" && step === 2 && (
                  <>
                    <dl className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Company / Institution</dt>
                        <dd className="mt-0.5 font-bold">{org}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Country &amp; Size</dt>
                        <dd className="mt-0.5 font-semibold">{country} · {size} employees</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Industry / Sector</dt>
                        <dd className="mt-0.5 font-semibold">{resolvedSectorLabel}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Official Email</dt>
                        <dd className="mt-0.5 truncate font-semibold">{email}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Admin Login Username</dt>
                        <dd className="mt-0.5 font-mono text-xs font-bold">{username}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Employee Directory</dt>
                        <dd className="mt-0.5 font-semibold text-[var(--accent)]">
                          {importLater ? "Clean slate (import later)" : "Include admin profile"}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] p-3.5 text-xs leading-relaxed text-[var(--muted)]">
                      <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                      <span>
                        Next step: you&apos;ll choose your{" "}
                        <strong className="text-[var(--ink)]">Subscription Plan</strong> (Free Trial, Growth, or Enterprise) before entering your dashboard
                        {importLater ? " and importing your workforce." : "."}
                      </span>
                    </div>

                    {error && (
                      <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]" role="alert">
                        {error}
                      </p>
                    )}

                    <div className="space-y-2.5 pt-2">
                      <button
                        className="btn w-full justify-center !min-h-[48px] !rounded-xl !px-5 !text-sm font-semibold shadow-md transition hover:brightness-105"
                        type="button"
                        disabled={pending}
                        onClick={() => void finish(importLater ? "/app/people" : "/app")}
                      >
                        <ShieldCheck size={16} />
                        <span>
                          {pending
                            ? "Creating institution account…"
                            : "Create Account & Choose Subscription Plan"}
                        </span>
                        <ArrowRight size={16} />
                      </button>

                      <div className={`grid gap-2 ${importLater ? "sm:grid-cols-2" : "grid-cols-1"}`}>
                        <button
                          className="btn ghost w-full justify-center !min-h-[44px] !rounded-xl !text-xs font-semibold"
                          type="button"
                          disabled={pending}
                          onClick={() => setStep(1)}
                        >
                          <ArrowLeft size={14} /> Back to Credentials
                        </button>
                        {importLater && (
                          <button
                            type="button"
                            disabled={pending}
                            className="btn ghost w-full justify-center !min-h-[44px] !rounded-xl !text-xs font-semibold"
                            onClick={() => void finish("/app")}
                          >
                            Skip Import · Choose Plan
                            <ArrowRight size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {/* ==================== PERSONAL FLOW ==================== */}
                {accountType === "personal" && step === 0 && (
                  <>
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                        I am registering as
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {PERSONAL_CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setPersonalCategory(cat.id)}
                            className={`rounded-xl border px-3 py-2 text-left transition ${
                              personalCategory === cat.id
                                ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_10%,var(--surface))] shadow-sm"
                                : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                            }`}
                          >
                            <span className="block text-xs font-bold text-[var(--ink)]">{cat.label}</span>
                            <span className="mt-0.5 block text-[0.68rem] leading-snug text-[var(--muted)]">{cat.hint}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Full Name
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><UserRound size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            required
                            autoFocus
                            autoComplete="name"
                            value={name}
                            placeholder="Ama Mensah"
                            onChange={(e) => { setName(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>

                      <label className="field-label">
                        Position / Role <span className="font-normal text-[var(--muted)]">(optional)</span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Briefcase size={16} /></span>
                          <select
                            className="field leading-icon-input"
                            value={personalRole}
                            onChange={(e) => setPersonalRole(e.target.value as "" | Role)}
                          >
                            {PERSONAL_ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value || "none"} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </span>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Gender / Sex <span className="font-normal text-[var(--muted)]">(optional)</span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><UserRound size={16} /></span>
                          <select
                            className="field leading-icon-input"
                            value={sex}
                            onChange={(e) => setSex(e.target.value as "" | "male" | "female")}
                          >
                            <option value="">Auto-detect from name</option>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                          </select>
                        </span>
                      </label>

                      <label className="field-label">
                        Job Title <span className="font-normal text-[var(--muted)]">(optional)</span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Briefcase size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            value={jobTitle}
                            placeholder="e.g., Operations Officer, Shift Supervisor"
                            onChange={(e) => setJobTitle(e.target.value)}
                          />
                        </span>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="field-label">
                        Work Email
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Mail size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            placeholder="ama@company.com"
                            onChange={(e) => { setEmail(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>

                      <label className="field-label">
                        Username
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><UserRound size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            required
                            minLength={3}
                            autoComplete="username"
                            value={username}
                            placeholder="ama.mensah"
                            onChange={(e) => { setUsername(e.target.value); setError(""); }}
                          />
                        </span>
                      </label>
                    </div>

                    <PasswordField label="Password" value={password} autoComplete="new-password" required onChange={setPassword} />
                    <PasswordField label="Confirm password" value={confirm} autoComplete="new-password" required onChange={setConfirm} />
                    <div>
                      <p className="text-xs text-[var(--muted)]">
                        Password strength:{" "}
                        <strong className="text-[var(--ink)]">
                          {password.length < 8 ? "too short" : password.length < 12 ? "workable" : "strong"}
                        </strong>
                      </p>
                      <div className="meter mt-1.5">
                        <span
                          style={{
                            width: `${password ? strength : 0}%`,
                            background: strength < 40 ? "var(--danger)" : strength < 80 ? "var(--warning)" : "var(--success)",
                          }}
                        />
                      </div>
                    </div>
                    {password && confirm && password !== confirm && (
                      <p className="text-xs font-medium text-[var(--danger)]">The two passwords do not match.</p>
                    )}

                    <button className="btn mt-1 w-full" type="button" disabled={!personalStep0Valid} onClick={() => setStep(1)}>
                      Continue to Company / Institution <ArrowRight size={15} />
                    </button>
                  </>
                )}

                {accountType === "personal" && step === 1 && (
                  <>
                    {/* Optional Company / Institution field with live existing-account popup */}
                    <div ref={orgComboRef} className="relative">
                      <label className="field-label">
                        <span>
                          Company / Institution{" "}
                          <span className="font-normal text-[var(--muted)]">(optional)</span>
                        </span>
                        <span className="leading-icon-wrap">
                          <span className="leading-icon" aria-hidden><Building2 size={16} /></span>
                          <input
                            className="field leading-icon-input"
                            autoFocus
                            value={selectedExistingOrg ? selectedExistingOrg.name : org}
                            readOnly={Boolean(selectedExistingOrg)}
                            placeholder="Start typing your company or institution name…"
                            onFocus={() => {
                              if (!selectedExistingOrg) setOrgPopupOpen(true);
                            }}
                            onChange={(e) => {
                              setOrg(e.target.value);
                              setSelectedExistingOrg(null);
                              setOrgPopupOpen(true);
                              setError("");
                            }}
                          />
                        </span>
                      </label>

                      {/* Live autocomplete popup for registered companies / institutions */}
                      <AnimatePresence>
                        {orgPopupOpen && !selectedExistingOrg && matchingOrgs.length > 0 && (
                          <motion.div
                            initial={{ opacity: 0, y: 6, scale: 0.99 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.99 }}
                            transition={{ duration: 0.16 }}
                            className="absolute left-0 right-0 top-[calc(100%+0.4rem)] z-30 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl"
                            role="listbox"
                            aria-label="Registered companies and institutions"
                          >
                            <div className="flex items-center justify-between border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_60%,var(--surface))] px-3.5 py-2 text-[0.7rem] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                              <span>Registered on Aegis — click to join</span>
                              <span>{matchingOrgs.length} found</span>
                            </div>
                            <div className="max-h-56 divide-y divide-[var(--line)] overflow-auto">
                              {matchingOrgs.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  role="option"
                                  aria-selected={false}
                                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                                  onClick={() => {
                                    setSelectedExistingOrg(item);
                                    setOrg(item.name);
                                    setCountry(item.country);
                                    setOrgPopupOpen(false);
                                    setError("");
                                  }}
                                >
                                  {item.logoUrl ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={item.logoUrl}
                                      alt={item.name}
                                      className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-black/10"
                                    />
                                  ) : (
                                    <span
                                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold text-white"
                                      style={{ background: "linear-gradient(135deg, var(--primary), var(--accent))" }}
                                    >
                                      {orgInitials(item.name)}
                                    </span>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-bold text-[var(--ink)]">{item.name}</p>
                                    <p className="truncate text-xs text-[var(--muted)]">
                                      {item.industry} · {item.country}
                                    </p>
                                  </div>
                                  <span className="shrink-0 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[0.68rem] font-bold text-emerald-700 dark:text-emerald-300">
                                    Select to join
                                  </span>
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {selectedExistingOrg ? (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300">
                                Existing Company Selected
                              </p>
                              <p className="mt-0.5 truncate text-base font-bold text-[var(--ink)]">
                                {selectedExistingOrg.name}
                              </p>
                              <p className="text-xs text-[var(--muted)]">
                                {selectedExistingOrg.industry} · {selectedExistingOrg.country}
                              </p>
                              <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                                After creating your account, you will appear on{" "}
                                <strong className="text-[var(--ink)]">{selectedExistingOrg.name}&apos;s</strong> dashboard and their administrator will be notified with your details.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
                            onClick={() => {
                              setSelectedExistingOrg(null);
                              setOrg("");
                              setOrgPopupOpen(true);
                            }}
                          >
                            <X size={12} /> Change
                          </button>
                        </div>
                      </motion.div>
                    ) : (
                      <>
                        <p className="text-xs leading-relaxed text-[var(--muted)]">
                          Start typing your company name — if your institution is already on Aegis, it will pop up to join immediately. Not listed yet? Type it manually and we&apos;ll automatically link you once they join and import their employee list (or you can join anytime from your dashboard).
                        </p>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="field-label">
                            Country <span className="font-normal text-[var(--muted)]">(optional)</span>
                            <span className="leading-icon-wrap">
                              <span className="leading-icon" aria-hidden><Globe size={16} /></span>
                              <input
                                className="field leading-icon-input"
                                value={country}
                                placeholder="Ghana"
                                onChange={(e) => setCountry(e.target.value)}
                              />
                            </span>
                          </label>

                          <label className="field-label">
                            Phone <span className="font-normal text-[var(--muted)]">(optional)</span>
                            <span className="leading-icon-wrap">
                              <span className="leading-icon" aria-hidden><Phone size={16} /></span>
                              <input
                                className="field leading-icon-input"
                                value={phone}
                                placeholder="+233 24 000 0000"
                                onChange={(e) => setPhone(e.target.value)}
                              />
                            </span>
                          </label>
                        </div>

                        <SectorDropdown
                          value={sectorSlug}
                          customValue={customSector}
                          onChange={(next) => { setSectorSlug(next); setError(""); }}
                          onCustomChange={(next) => { setCustomSector(next); setError(""); }}
                          optional
                        />
                      </>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button className="btn ghost" type="button" onClick={() => setStep(0)}>
                        <ArrowLeft size={14} /> Back
                      </button>
                      <button className="btn flex-1" type="button" disabled={!personalStep1Valid} onClick={() => setStep(2)}>
                        Review Account <ArrowRight size={15} />
                      </button>
                    </div>
                  </>
                )}

                {accountType === "personal" && step === 2 && (
                  <>
                    <dl className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Full Name</dt>
                        <dd className="mt-0.5 font-bold">{name}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Account Category</dt>
                        <dd className="mt-0.5 font-semibold">
                          {PERSONAL_CATEGORIES.find((c) => c.id === personalCategory)?.label ?? "Employee"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Position / Role</dt>
                        <dd className="mt-0.5 font-semibold">
                          {jobTitle.trim() || PERSONAL_ROLE_OPTIONS.find((r) => r.value === personalRole)?.label.replace(" (optional)", "") || "Employee"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Email</dt>
                        <dd className="mt-0.5 truncate font-semibold">{email}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-[var(--muted)]">Username</dt>
                        <dd className="mt-0.5 font-mono text-xs font-bold">{username}</dd>
                      </div>
                      {selectedExistingOrg ? (
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-[var(--muted)]">Joining Registered Company</dt>
                          <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 size={15} />
                            {selectedExistingOrg.name} ({selectedExistingOrg.industry} · {selectedExistingOrg.country})
                          </dd>
                        </div>
                      ) : (
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-[var(--muted)]">Company / Institution</dt>
                          <dd className="mt-0.5 font-semibold">
                            {org.trim()
                              ? `${org.trim()} (will auto-connect when registered & imported)`
                              : "Personal account (connect to an institution anytime from dashboard)"}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {selectedExistingOrg ? (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] p-3.5 text-xs leading-relaxed text-[var(--muted)]">
                        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                        <span>
                          Your profile will immediately appear on{" "}
                          <strong className="text-[var(--ink)]">{selectedExistingOrg.name}&apos;s</strong> dashboard, and their administrator will receive a notification with your full details.
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] p-3.5 text-xs leading-relaxed text-[var(--muted)]">
                        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                        <span>
                          You will sign in to your{" "}
                          <strong className="text-[var(--ink)]">Personal / Employee Dashboard</strong>.{" "}
                          {org.trim()
                            ? `Once ${org.trim()} joins Aegis and imports their employee list matching your email or name, you'll be connected automatically — or search & join directly from your dashboard.`
                            : "You can search for and join your company anytime directly from your dashboard."}
                        </span>
                      </div>
                    )}

                    {error && (
                      <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm text-[var(--danger)]" role="alert">
                        {error}
                      </p>
                    )}

                    <div className="space-y-2.5 pt-2">
                      <button
                        className="btn w-full justify-center !min-h-[48px] !rounded-xl !px-5 !text-sm font-semibold shadow-md transition hover:brightness-105"
                        type="button"
                        disabled={pending}
                        onClick={() => void finish("/app")}
                      >
                        <Lock size={15} />
                        <span>
                          {pending
                            ? selectedExistingOrg
                              ? `Joining ${selectedExistingOrg.name}…`
                              : "Creating your account…"
                            : selectedExistingOrg
                              ? `Create Account & Join ${selectedExistingOrg.name}`
                              : "Create Personal Account & Open Dashboard"}
                        </span>
                        <ArrowRight size={16} />
                      </button>
                      <button
                        className="btn ghost w-full justify-center !min-h-[44px] !rounded-xl !text-xs font-semibold"
                        type="button"
                        disabled={pending}
                        onClick={() => setStep(1)}
                      >
                        <ArrowLeft size={14} /> Back to Edit Details
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="live-dot" />
              {accountType === "institution"
                ? "Ready for Workforce Import"
                : selectedExistingOrg
                  ? `Linking to ${selectedExistingOrg.name}`
                  : "Workspace Onboarding Active"}
            </span>
            <span>
              Already have an account?{" "}
              <Link href="/login" className="font-semibold text-[var(--primary)] hover:underline">
                Sign in
              </Link>
            </span>
          </div>
        </div>
      </motion.div>
    </ThemeScope>
  );
}
