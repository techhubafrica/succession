"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Building2, Loader2, Moon, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { PasswordField } from "@/components/auth/password-field";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";

type Unit = { id: string; parentId: string | null; name: string; kind: string };
type PersonOption = { id: string; name: string; title: string; unitId: string; role: string };

function defaultUsernameFor(first?: string, last?: string, email?: string): string {
  const f = (first ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const l = (last ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (f && l) return `${f}.${l}`;
  if (f && f.length >= 3) return f;
  const local = (email ?? "").split("@")[0]?.toLowerCase().replace(/[^a-z0-9._-]/g, "") ?? "";
  return local.length >= 3 ? local : "";
}

function unitDisplayLabel(unit: Unit, allUnits: Unit[]): string {
  const parent = unit.parentId ? allUnits.find((u) => u.id === unit.parentId) : undefined;
  const kindLabel = unit.kind.replaceAll("_", " ");
  if (parent && parent.parentId !== null) {
    return `${unit.name} (${kindLabel} · ${parent.name})`;
  }
  return `${unit.name} (${kindLabel})`;
}

type JoinRole = "employee" | "supervisor" | "branch_manager" | "regional_director" | "hr";

const POSITION_OPTIONS: { value: JoinRole; label: string; hint: string }[] = [
  { value: "employee", label: "Employee (No management position)", hint: "Personal self-service dashboard: your tasks, leave, KPIs, development & messages." },
  { value: "supervisor", label: "Supervisor", hint: "Team lead dashboard: manage direct reports, approve leave, assign tasks & review KPIs." },
  { value: "branch_manager", label: "Branch Manager", hint: "Branch operations dashboard: branch team oversight, leave approvals, succession & tasks." },
  { value: "regional_director", label: "Regional Director", hint: "Regional leadership dashboard: multi-branch oversight, approvals, succession & analytics." },
  { value: "hr", label: "HR Officer", hint: "HR & talent command dashboard: workforce directory, recruitment/invites, succession & AI inbox." },
];

function normalizeInitialRole(raw: string): JoinRole {
  if (raw === "supervisor" || raw === "branch_manager" || raw === "regional_director" || raw === "hr") {
    return raw;
  }
  return "employee";
}

export function JoinView({
  company,
  orgLogoUrl,
  orgPrimary,
  orgAccent,
  email,
  token,
  status,
  title,
  role,
  units,
  people,
  suggestedFirstName,
  suggestedLastName,
  suggestedUnitId,
  suggestedSupervisorId,
}: {
  company: string;
  orgLogoUrl?: string;
  orgPrimary?: string;
  orgAccent?: string;
  email: string;
  token: string;
  status: "pending" | "registered";
  title?: string;
  role: string;
  units: Unit[];
  people: PersonOption[];
  suggestedFirstName?: string;
  suggestedLastName?: string;
  suggestedUnitId?: string;
  suggestedSupervisorId?: string;
}) {
  const [first, setFirst] = useState(suggestedFirstName ?? "");
  const [last, setLast] = useState(suggestedLastName ?? "");
  const [sex, setSex] = useState<"male" | "female" | "">("");
  const [selectedRole, setSelectedRole] = useState<JoinRole>(() => normalizeInitialRole(role));
  const [jobTitle, setJobTitle] = useState(title && title !== "Team Member" && title !== "Team member" ? title : "");
  const [username, setUsername] = useState(() => defaultUsernameFor(suggestedFirstName, suggestedLastName, email));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  // Selectable units: prefer non-root branches/departments/teams, falling back to all units
  const selectableUnits = useMemo(() => {
    const nonRoot = units.filter((u) => u.parentId !== null);
    return nonRoot.length > 0 ? nonRoot : units;
  }, [units]);

  const initialUnit =
    (suggestedUnitId && units.some((u) => u.id === suggestedUnitId) ? suggestedUnitId : "") ||
    selectableUnits[0]?.id ||
    units[0]?.id ||
    "";

  const [unitId, setUnitId] = useState(initialUnit);
  const [supervisorId, setSupervisorId] = useState(suggestedSupervisorId ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { mode, toggle } = useColorMode();

  const supervisors = useMemo(() => {
    const leaders = people.filter((p) =>
      ["supervisor", "branch_manager", "regional_director", "hr", "institution_admin"].includes(p.role),
    );
    return leaders.length > 0 ? leaders : people;
  }, [people]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const cleanFirst = first.trim();
    const cleanLast = last.trim();
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, "");
    const resolvedUnit = unitId || selectableUnits[0]?.id || units[0]?.id || "";

    if (!cleanFirst) {
      setError("Please enter your first name.");
      return;
    }
    if (!cleanLast) {
      setError("Please enter your last name.");
      return;
    }
    if (cleanUsername.length < 3) {
      setError("Username must be at least 3 characters (without spaces).");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (!resolvedUnit) {
      setError("Please choose your branch or department.");
      return;
    }

    setPending(true);
    setError("");

    try {
      const response = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          token,
          firstName: cleanFirst,
          lastName: cleanLast,
          sex: sex || undefined,
          role: selectedRole,
          title: jobTitle.trim() || undefined,
          username: cleanUsername,
          password,
          unitId: resolvedUnit,
          supervisorId: supervisorId || undefined,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        setError(result?.error ?? "Could not create your account. Please try again.");
        setPending(false);
        return;
      }
      // Redirect to their personal sign-in page so they log in with the credentials they just created
      window.location.assign(result.redirectTo || `/login?joined=1&username=${encodeURIComponent(cleanUsername)}`);
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
      setPending(false);
    }
  }

  if (status === "registered") {
    return (
      <ThemeScope slug="generic" mode={mode} brand={{ primary: orgPrimary || "#D76909", accent: orgAccent || "#1F8A4C" }} className="auth-stage">
        <div className="auth-card hero-in max-w-xl">
          <div className="auth-form">
            <ShieldMark className="h-8 w-8" />
            <h1 className="display mt-4 text-4xl">This invitation is already used.</h1>
            <p className="mt-3 text-sm text-[var(--muted)]">{email} already has an account at {company}. Sign in with the username and password you chose.</p>
            <Link className="btn mt-6" href="/login">Sign in</Link>
          </div>
        </div>
      </ThemeScope>
    );
  }

  return (
    <ThemeScope slug="generic" mode={mode} brand={{ primary: orgPrimary || "#D76909", accent: orgAccent || "#1F8A4C" }} className="auth-stage">
      <div className="auth-card hero-in">
        <aside className="auth-aside">
          {orgLogoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={orgLogoUrl} alt={company} className="h-14 w-14 rounded-2xl border border-white/25 object-cover shadow-lg" />
          ) : (
            <Building2 size={36} />
          )}
          <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-white/80">You are joining</p>
          <p className="display mt-3 text-5xl">{company}</p>
          <p className="mt-4 text-sm leading-relaxed text-white/85">
            The company name and email are locked to your invitation for {company}. Once you create your account, you can update your profile, photo, phone, skills, and password anytime under Settings.
          </p>
        </aside>

        <form className="auth-form grid gap-3" onSubmit={submit} noValidate>
          <div className="flex items-center justify-between gap-3">
            <p className="kicker">Create your account</p>
            <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>
              {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
          <h1 className="display text-4xl">Join {company}</h1>
          <p className="text-sm text-[var(--muted)]">
            Complete your account details below. Choose <strong>Employee</strong> if you do not hold a management position, or choose your leadership position to unlock that role&apos;s dashboard.
          </p>

          <p className="text-sm font-semibold">Your details</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label">Company
              <input className="field" value={company} readOnly aria-label="Company name" />
            </label>
            <label className="field-label">Work email
              <input className="field" value={email} readOnly aria-label="Work email" />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label">First name
              <input
                className="field"
                value={first}
                required
                placeholder="First name"
                onChange={(event) => {
                  setFirst(event.target.value);
                  setError("");
                }}
              />
            </label>
            <label className="field-label">Last name
              <input
                className="field"
                value={last}
                required
                placeholder="Last name"
                onChange={(event) => {
                  setLast(event.target.value);
                  setError("");
                }}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label">Sex (optional)
              <select
                className="field"
                value={sex}
                onChange={(event) => setSex(event.target.value as "male" | "female" | "")}
              >
                <option value="">Select sex…</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
            <label className="field-label">Job title (optional)
              <input
                className="field"
                value={jobTitle}
                placeholder="e.g. Teller, Analyst, Branch Manager"
                onChange={(event) => setJobTitle(event.target.value)}
              />
            </label>
          </div>
          <label className="field-label">Position / Access Level
            <select
              className="field"
              value={selectedRole}
              onChange={(event) => setSelectedRole(event.target.value as JoinRole)}
            >
              {POSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-[var(--muted)]">
              {POSITION_OPTIONS.find((opt) => opt.value === selectedRole)?.hint}
            </span>
          </label>
          <label className="field-label">Username
            <input
              className="field"
              value={username}
              required
              minLength={3}
              autoComplete="username"
              placeholder="e.g. michael.asare"
              onChange={(event) => {
                setUsername(event.target.value);
                setError("");
              }}
            />
          </label>
          <PasswordField
            label="Password (at least 8 characters)"
            value={password}
            autoComplete="new-password"
            required
            onChange={(val) => {
              setPassword(val);
              setError("");
            }}
          />
          <PasswordField
            label="Confirm password"
            value={confirm}
            autoComplete="new-password"
            required
            onChange={(val) => {
              setConfirm(val);
              setError("");
            }}
          />

          <p className="pt-2 text-sm font-semibold">Where you work in {company}</p>
          {selectableUnits.length > 0 && (
            <label className="field-label">Branch / Department
              <select
                className="field"
                value={unitId}
                onChange={(event) => {
                  setUnitId(event.target.value);
                  setError("");
                }}
              >
                {selectableUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unitDisplayLabel(unit, units)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field-label">Supervisor (optional)
            <select
              className="field"
              value={supervisorId}
              onChange={(event) => setSupervisorId(event.target.value)}
            >
              <option value="">Auto-assign / No supervisor yet</option>
              {supervisors.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name} · {person.title}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3.5 py-2.5 text-sm font-medium text-[var(--danger)]" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn mt-2" disabled={pending}>
            {pending && <Loader2 size={15} className="animate-spin" />}
            {pending ? "Creating your account…" : "Create your account"}
          </button>
        </form>
      </div>
    </ThemeScope>
  );
}
