"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Moon, Sun } from "lucide-react";
import { ThemeScope } from "@/components/theme";
import { PasswordField } from "@/components/auth/password-field";
import { ShieldMark, useColorMode } from "@/components/marketing/chrome";
import { acceptInviteAction } from "@/lib/actions";

type Unit = { id: string; parentId: string | null; name: string; kind: string };
type PersonOption = { id: string; name: string; title: string; unitId: string; role: string };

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
  suggestedUnitId?: string;
  suggestedSupervisorId?: string;
}) {
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [countryId, setCountryId] = useState(ancestor(units, suggestedUnitId, "country") ?? "");
  const [regionId, setRegionId] = useState(ancestor(units, suggestedUnitId, "region") ?? "");
  const [branchId, setBranchId] = useState(ancestor(units, suggestedUnitId, "branch") ?? "");
  const [unitId, setUnitId] = useState(suggestedUnitId ?? "");
  const [supervisorId, setSupervisorId] = useState(suggestedSupervisorId ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { mode, toggle } = useColorMode();

  const countries = units.filter((unit) => unit.kind === "country");
  const regions = units.filter((unit) => unit.kind === "region" && (!countryId || unit.parentId === countryId || ancestor(units, unit.id, "country") === countryId));
  const branches = units.filter((unit) => unit.kind === "branch" && (!regionId || unit.parentId === regionId || ancestor(units, unit.id, "region") === regionId));
  const desks = useMemo(() => {
    const parent = branchId || regionId || countryId;
    return units.filter((unit) => ["department", "division", "office", "team", "site"].includes(unit.kind) && (!parent || unit.parentId === parent || ancestor(units, unit.id, "branch") === branchId));
  }, [branchId, countryId, regionId, units]);
  const leaders = people.filter((person) => ["supervisor", "branch_manager", "hr", "institution_admin"].includes(person.role));
  const supervisors = leaders.filter((person) => !branchId || person.unitId === branchId || person.role === "institution_admin" || ancestor(units, person.unitId, "branch") === branchId);
  const placement = desks.length > 0
    ? (unitId || desks[0].id)
    : (branchId || regionId || countryId || suggestedUnitId || units[0]?.id || "");
  const ready = first && last && username.trim().length >= 3 && password.length >= 8 && password === confirm && placement;

  async function submit() {
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setPending(true);
    setError("");
    const result = await acceptInviteAction({
      token,
      firstName: first,
      lastName: last,
      username,
      password,
      unitId: placement,
      supervisorId: supervisorId || undefined,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not create the account.");
      return;
    }
    router.push("/app");
    router.refresh();
  }

  if (status === "registered") {
    return (
      <ThemeScope slug="generic" mode={mode} brand={{ primary: "#D76909", accent: "#1F8A4C" }} className="auth-stage">
        <div className="auth-card hero-in max-w-xl">
          <div className="auth-form">
            <ShieldMark className="h-8 w-8" />
            <h1 className="display mt-4 text-4xl">This invitation is already used.</h1>
            <p className="mt-3 text-sm text-[var(--muted)]">{email} has an account at {company}. Sign in with the username chosen on this form.</p>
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
          <p className="mt-4 text-sm leading-relaxed text-white/85">The company name is fixed because this link was sent for {company}. A supervisor or branch manager is optional. If that chair is empty, leave does not wait on it.</p>
        </aside>
        <form className="auth-form grid gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <div className="flex items-center justify-between gap-3">
            <p className="kicker">Create your account</p>
            <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>{mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
          </div>
          <h1 className="display text-4xl">Join {company}</h1>
          <p className="text-sm text-[var(--muted)]">{title || "Team member"} · {role.replaceAll("_", " ")}. Every field below is required before the account can open.</p>
          <p className="text-sm font-semibold">Your details</p>
          <label className="field-label">Company
            <input className="field" value={company} readOnly aria-label="Company name" />
          </label>
          <label className="field-label">Work email
            <input className="field" value={email} readOnly aria-label="Work email" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field-label">First name
              <input className="field" value={first} required onChange={(event) => setFirst(event.target.value)} />
            </label>
            <label className="field-label">Last name
              <input className="field" value={last} required onChange={(event) => setLast(event.target.value)} />
            </label>
          </div>
          <label className="field-label">Username
            <input className="field" value={username} required minLength={3} autoComplete="username" onChange={(event) => setUsername(event.target.value)} />
          </label>
          <PasswordField label="Password" value={password} autoComplete="new-password" required onChange={setPassword} />
          <PasswordField label="Confirm password" value={confirm} autoComplete="new-password" required onChange={setConfirm} />
          <p className="pt-2 text-sm font-semibold">Where you work in {company}</p>
          {countries.length > 0 && (
            <label className="field-label">Country
              <select className="field" required value={countryId} onChange={(event) => { setCountryId(event.target.value); setRegionId(""); setBranchId(""); setUnitId(""); }}>
                <option value="">Choose a country</option>
                {countries.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </label>
          )}
          {regions.length > 0 && (
            <label className="field-label">Region
              <select className="field" required value={regionId} onChange={(event) => { setRegionId(event.target.value); setBranchId(""); setUnitId(""); }}>
                <option value="">Choose a region</option>
                {regions.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </label>
          )}
          {branches.length > 0 && (
            <label className="field-label">Branch
              <select className="field" required value={branchId} onChange={(event) => { setBranchId(event.target.value); setUnitId(""); }}>
                <option value="">Choose a branch</option>
                {branches.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </label>
          )}
          {desks.length > 0 && (
            <label className="field-label">Department
              <select className="field" required value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                <option value="">Choose a department</option>
                {desks.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
              </select>
            </label>
          )}
          <label className="field-label">Supervisor (optional)
            <select className="field" value={supervisorId} onChange={(event) => setSupervisorId(event.target.value)}>
              <option value="">No supervisor</option>
              {supervisors.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.title}</option>)}
            </select>
          </label>
          {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}
          <button className="btn mt-2" disabled={pending || !ready}>{pending ? "Creating your account…" : "Create account"}</button>
        </form>
      </div>
    </ThemeScope>
  );
}

function ancestor(units: Unit[], id: string | undefined, kind: string) {
  let current = units.find((unit) => unit.id === id);
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    if (current.kind === kind) return current.id;
    seen.add(current.id);
    current = units.find((unit) => unit.id === current?.parentId);
  }
  return "";
}
