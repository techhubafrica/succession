"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Globe2,
  HelpCircle,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { saveWhiteLabelAction } from "@/lib/suite-actions";
import { LineTabs, PageHead, Panel, StatTiles, initials } from "@/components/workspace/console";
import { FlashBanner } from "@/components/workspace/flash-banner";
import { planDomainTier } from "@/lib/payment-types";
import {
  PLATFORM_BASE_DOMAIN,
  PLATFORM_CNAME_TARGET,
  PLATFORM_DEFAULT_HOST,
  defaultWhiteLabelConfig,
} from "@/lib/white-label";
import { useWorkspace } from "@/components/workspace/state";

type RegistrarKey = "cloudflare" | "namecheap" | "godaddy" | "cpanel";

const REGISTRAR_GUIDES: Record<RegistrarKey, { label: string; steps: string[] }> = {
  cloudflare: {
    label: "Cloudflare",
    steps: [
      "Log in to dash.cloudflare.com and click your domain name.",
      "Open DNS → Records in the left sidebar, then click Add record.",
      "Copy each record (Type, Name/Host, Target/Content) from the table above.",
      "Set Proxy status to DNS only (grey cloud) while verifying so our SSL check can read the record cleanly.",
      "Click Save, wait 1–5 minutes, and click Verify DNS Records below.",
    ],
  },
  namecheap: {
    label: "Namecheap",
    steps: [
      "Sign in to Namecheap → Domain List → click Manage next to your domain.",
      "Open the Advanced DNS tab.",
      "Click Add New Record for each row in the table above (A, CNAME, or TXT).",
      "Paste the Host and Value exactly as shown (keep TTL on Automatic).",
      "Save all changes, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  godaddy: {
    label: "GoDaddy",
    steps: [
      "Sign in to your GoDaddy Domain Portfolio and select your domain.",
      "Click DNS → DNS Records → Add New Record.",
      "Choose the Type (A, CNAME, or TXT), paste the Name (Host) and Value, and leave TTL on Default.",
      "Click Save for each record, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  cpanel: {
    label: "cPanel / Web Host",
    steps: [
      "Log in to your hosting cPanel (or ask your IT team / domain host).",
      "Open Domains → Zone Editor and click Manage next to your domain.",
      "Click + Add Record and add each A, CNAME, and TXT record from the table above.",
      "Save changes, wait 5–15 minutes for propagation, then click Verify DNS Records.",
    ],
  },
};

export function WhiteLabelScreen() {
  const { data, setData, user, orgName, orgLogo, activePlan } = useWorkspace();
  const wl = data.tenant.settings?.whiteLabel ?? defaultWhiteLabelConfig();
  const tier = planDomainTier(activePlan);
  const isComprehensive = tier === "custom_domain";
  const isAdmin = user.role === "institution_admin";

  const [tab, setTab] = useState("dns");
  const [domainMode, setDomainMode] = useState<"techhub_subdomain" | "custom_domain">(
    wl.domainMode ?? (wl.customDomain ? "custom_domain" : "techhub_subdomain"),
  );
  const [customDomain, setCustomDomain] = useState(wl.customDomain ?? "");
  const [subdomainSlug, setSubdomainSlug] = useState(wl.subdomainSlug ?? "");
  const [registrar, setRegistrar] = useState<RegistrarKey>("cloudflare");
  const [hidePlatformBranding, setHidePlatformBranding] = useState(Boolean(wl.hidePlatformBranding));
  const [customPortalTitle, setCustomPortalTitle] = useState(wl.customPortalTitle ?? `${orgName} Succession Portal`);
  const [customLoginHeadline, setCustomLoginHeadline] = useState(wl.customLoginHeadline ?? `Welcome to ${orgName}`);
  const [customSupportEmail, setCustomSupportEmail] = useState(wl.customSupportEmail ?? "");
  const [customFooterText, setCustomFooterText] = useState(wl.customFooterText ?? "");
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(""), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleSaveSubdomain(event: React.FormEvent) {
    event.preventDefault();
    if (!isComprehensive || !isAdmin) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveWhiteLabelAction({
        serviceModel: "managed_service",
        domainMode: "techhub_subdomain",
        subdomainSlug,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not save your subdomain.");
      } else {
        setData(res.snapshot);
        const savedSlug = res.snapshot.tenant.settings?.whiteLabel?.subdomainSlug;
        setNotice(
          savedSlug
            ? `Saved! Your branded TechHubAfrica address is https://${savedSlug}.${PLATFORM_BASE_DOMAIN} — zero DNS setup required.`
            : `Reset to default TechHubAfrica address https://${PLATFORM_DEFAULT_HOST}.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your subdomain.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCustomDomain(event: React.FormEvent) {
    event.preventDefault();
    if (!isComprehensive || !isAdmin) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveWhiteLabelAction({
        serviceModel: "managed_service",
        domainMode: "custom_domain",
        customDomain,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not save custom domain.");
      } else {
        setData(res.snapshot);
        const savedDomain = res.snapshot.tenant.settings?.whiteLabel?.customDomain;
        setNotice(
          savedDomain
            ? `DNS records generated for ${savedDomain}! Follow Step 2 below to paste them into your domain provider, then click Verify DNS Records.`
            : "Custom domain cleared.",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save custom domain.");
    } finally {
      setSaving(false);
    }
  }

  async function handleVerifyDns() {
    if (!isComprehensive || !isAdmin || verifying) return;
    setVerifying(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/workspace/white-label/verify-dns", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error || "DNS verification failed.");
      } else {
        if (json.snapshot) setData(json.snapshot);
        if (json.verified) setNotice(json.message);
        else setError(json.message);
      }
    } catch {
      setError("Could not reach the DNS verification service. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleSaveBranding(event: React.FormEvent) {
    event.preventDefault();
    if (!isComprehensive || !isAdmin) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveWhiteLabelAction({
        hidePlatformBranding,
        customPortalTitle,
        customLoginHeadline,
        customSupportEmail,
        customFooterText,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not save white-label branding.");
      } else {
        setData(res.snapshot);
        setNotice("White-label branding preferences saved.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save white-label branding.");
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="console-page studio-page">
        <PageHead
          icon={<Globe2 size={22} />}
          title="White Labelling"
          subtitle="Domain connection, DNS records, and white-label controls are restricted to the company administrator."
        />
        <Panel>
          <p className="text-sm text-[var(--muted)]">
            Only your institution&apos;s Company Administrator can access White Labelling and DNS configuration.
          </p>
        </Panel>
      </div>
    );
  }

  const liveWl = data.tenant.settings?.whiteLabel ?? defaultWhiteLabelConfig();
  const dnsRecords = liveWl.dnsRecords ?? [];
  const verifiedRecords = dnsRecords.filter((r) => r.verified).length;
  const activeDisplayHost =
    domainMode === "custom_domain" && (customDomain.trim() || liveWl.customDomain)
      ? (customDomain.trim() || liveWl.customDomain || PLATFORM_DEFAULT_HOST)
      : (subdomainSlug.trim() || liveWl.subdomainSlug)
        ? `${(subdomainSlug.trim() || liveWl.subdomainSlug)}.${PLATFORM_BASE_DOMAIN}`
        : PLATFORM_DEFAULT_HOST;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Globe2 size={22} />}
        title="White Labelling & Custom Domain"
        subtitle="Present the platform exclusively under your own company domain (e.g. samsuccession.com or succession.ghipps.com) while TechHubAfrica manages everything behind the scenes."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/app/company-setup" className="btn ghost slim">
              Company Setup →
            </Link>
            {!isComprehensive && (
              <Link href="/subscribe" className="btn slim">
                <CreditCard size={14} /> Upgrade to Comprehensive
              </Link>
            )}
          </div>
        )}
      />

      <StatTiles items={[
        { label: "Current Plan", value: activePlan.name, note: isComprehensive ? "White label unlocked" : "Comprehensive required", tone: isComprehensive ? "green" : "amber" },
        { label: "Active Mode", value: domainMode === "custom_domain" ? "Custom Domain" : "TechHub Subdomain", note: "Managed by TechHubAfrica", tone: "blue" },
        { label: "DNS Status", value: domainMode === "techhub_subdomain" ? "Instant (No DNS)" : liveWl.dnsStatus === "verified" ? "Verified" : liveWl.dnsStatus === "pending_dns" ? "Pending DNS" : "Not Set", tone: domainMode === "techhub_subdomain" || liveWl.dnsStatus === "verified" ? "green" : "amber" },
        { label: "HTTPS / SSL", value: domainMode === "techhub_subdomain" || liveWl.sslStatus === "active" ? "Active (HTTPS)" : "Pending DNS", tone: domainMode === "techhub_subdomain" || liveWl.sslStatus === "active" ? "green" : "teal" },
      ]} />

      {!isComprehensive ? (
        <section className="panel space-y-5 p-6 sm:p-8">
          <div className="flex flex-wrap items-start gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--surface))] text-[var(--primary)]">
              <Lock size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--primary)]">
                Comprehensive Plan Required · Your Plan: {activePlan.name}
              </p>
              <h2 className="mt-1 text-2xl font-bold">White Labelling &amp; Custom Domain DNS</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
                With the <strong>Comprehensive</strong> plan, your staff and stakeholders see ONLY your own domain (such as <strong>samsuccession.com</strong> or <strong>succession.ghipps.com</strong>) and your own company branding — never <code>succession.techhubafrica.org</code> — while TechHubAfrica manages hosting, security, updates, and backups behind the scenes.
              </p>
            </div>
          </div>

          <PlanDomainTierGrid currentTier={tier} />

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/subscribe" className="btn">
              <CreditCard size={15} /> Upgrade to Comprehensive Plan
            </Link>
            {tier === "subdomain" && (
              <Link href="/app/company-setup" className="btn ghost">
                Configure Your *.{PLATFORM_BASE_DOMAIN} Subdomain →
              </Link>
            )}
          </div>
        </section>
      ) : (
        <>
          <LineTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "dns", label: "Domain & DNS Setup" },
              { id: "branding", label: "White-Label Branding" },
              { id: "plans", label: "Plan & Domain Tiers" },
            ]}
          />

          <FlashBanner tone="error" message={error} onClose={() => setError("")} />
          <FlashBanner tone="success" message={notice} onClose={() => setNotice("")} />

          {tab === "dns" && (
            <div className="space-y-4">
              {/* Mode selector — two genuinely distinct experiences */}
              <Panel title="Choose How Staff Access Your Workspace" icon={<Server size={15} />}>
                <p className="mb-3 text-sm text-[var(--muted)]">
                  In both options, <strong>TechHubAfrica hosts, updates, backs up, and manages the entire system behind the scenes</strong>. Choose whether people visit a TechHubAfrica subdomain or your own branded domain.
                </p>
                <div className="grid gap-3 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setDomainMode("techhub_subdomain")}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      domainMode === "techhub_subdomain"
                        ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">Option A · TechHubAfrica Subdomain</p>
                      {domainMode === "techhub_subdomain" && <span className="pill ok">Selected</span>}
                    </div>
                    <code className="mt-1.5 inline-block rounded bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
                      https://yourcompany.{PLATFORM_BASE_DOMAIN}
                    </code>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                      Instant setup with <strong>zero DNS configuration</strong>. Great when you want a branded company link immediately without touching domain settings.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDomainMode("custom_domain")}
                    className={`rounded-2xl border-2 p-4 text-left transition ${
                      domainMode === "custom_domain"
                        ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--primary)]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold">Option B · Your Own Custom Domain (White-Label)</p>
                      {domainMode === "custom_domain" && <span className="pill ok">Selected</span>}
                    </div>
                    <code className="mt-1.5 inline-block rounded bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
                      https://samsuccession.com &nbsp;or&nbsp; https://succession.yourcompany.com
                    </code>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                      Your staff and executives see <strong>only your domain name</strong> (never <code>{PLATFORM_DEFAULT_HOST}</code>), while TechHubAfrica continues managing the platform behind the scenes.
                    </p>
                  </button>
                </div>
              </Panel>

              {/* OPTION A: TechHubAfrica Subdomain UI */}
              {domainMode === "techhub_subdomain" && (
                <Panel title="Configure Your Branded TechHubAfrica Subdomain" icon={<Globe2 size={15} />}>
                  <form className="space-y-4" onSubmit={handleSaveSubdomain}>
                    <p className="text-sm text-[var(--muted)]">
                      Pick a short name for your company. SSL and routing are automatic — no registrar or DNS records needed.
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="field-label flex-1 min-w-[240px]">
                        Company Subdomain
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-2.5 py-2 text-xs text-[var(--muted)]">https://</span>
                          <input
                            className="field"
                            value={subdomainSlug}
                            onChange={(e) => setSubdomainSlug(e.target.value)}
                            placeholder="e.g. sam or ghipps"
                          />
                          <span className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--muted)]">
                            .{PLATFORM_BASE_DOMAIN}
                          </span>
                        </div>
                      </label>
                      <button type="submit" className="btn" disabled={saving}>
                        <Sparkles size={15} /> {saving ? "Saving…" : "Activate Subdomain"}
                      </button>
                    </div>
                    <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/60 p-3.5 text-xs">
                      <span className="font-bold text-[var(--ink)]">Live Preview URL: </span>
                      <code className="font-semibold text-[var(--primary)]">
                        https://{(subdomainSlug.trim() || "yourcompany")}.{PLATFORM_BASE_DOMAIN}
                      </code>
                    </div>
                  </form>
                </Panel>
              )}

              {/* OPTION B: Custom Domain + Clear Step-by-Step DNS Guide */}
              {domainMode === "custom_domain" && (
                <>
                  <Panel title="Step 1 · Enter Your Custom Domain" icon={<Globe2 size={15} />}>
                    <form className="space-y-4" onSubmit={handleSaveCustomDomain}>
                      <p className="text-sm text-[var(--muted)]">
                        Type the exact domain or company subdomain you want your people to see in their browser (for example <strong>samsuccession.com</strong> or <strong>succession.ghipps.com</strong>). TechHubAfrica will run and manage the entire platform seamlessly behind it.
                      </p>
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="field-label flex-1 min-w-[260px]">
                          Your Domain Name
                          <input
                            className="field"
                            value={customDomain}
                            onChange={(e) => setCustomDomain(e.target.value)}
                            placeholder="e.g. samsuccession.com or succession.ghipps.com"
                          />
                        </label>
                        <button type="submit" className="btn" disabled={saving}>
                          <Sparkles size={15} /> {saving ? "Generating…" : "Save Domain & Generate DNS Records"}
                        </button>
                      </div>
                    </form>
                  </Panel>

                  <Panel
                    title="Step 2 · Copy & Add These DNS Records at Your Domain Provider"
                    icon={<ShieldCheck size={15} />}
                    extra={
                      dnsRecords.length > 0 ? (
                        <span className={`pill ${liveWl.dnsStatus === "verified" ? "ok" : "wait"}`}>
                          {verifiedRecords}/{dnsRecords.length} verified
                        </span>
                      ) : undefined
                    }
                  >
                    {dnsRecords.length === 0 ? (
                      <p className="text-sm text-[var(--muted)]">
                        Enter your custom domain in Step 1 above and click <strong>Save Domain &amp; Generate DNS Records</strong>. Your personalized DNS records and exact instructions will appear here.
                      </p>
                    ) : (
                      <div className="space-y-5">
                        <div className="overflow-auto">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Type</th>
                                <th>Host / Name</th>
                                <th>Value / Points To</th>
                                <th>TTL</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {dnsRecords.map((rec) => (
                                <tr key={rec.id}>
                                  <td><span className="pill info font-mono">{rec.type}</span></td>
                                  <td>
                                    <div className="flex items-center gap-1.5">
                                      <code className="rounded bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold">{rec.host}</code>
                                      <button
                                        type="button"
                                        className="icon-btn grid h-7 w-7"
                                        aria-label={`Copy host ${rec.host}`}
                                        onClick={() => void copyText(`${rec.id}-host`, rec.host)}
                                      >
                                        {copiedKey === `${rec.id}-host` ? <Check size={12} /> : <Copy size={12} />}
                                      </button>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="flex items-center gap-1.5">
                                      <code className="break-all rounded bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">{rec.value}</code>
                                      <button
                                        type="button"
                                        className="icon-btn grid h-7 w-7 shrink-0"
                                        aria-label={`Copy value ${rec.value}`}
                                        onClick={() => void copyText(`${rec.id}-val`, rec.value)}
                                      >
                                        {copiedKey === `${rec.id}-val` ? <Check size={12} /> : <Copy size={12} />}
                                      </button>
                                    </div>
                                    <p className="mt-1 text-[0.72rem] text-[var(--muted)]">{rec.purpose}</p>
                                  </td>
                                  <td className="text-xs text-[var(--muted)]">{rec.ttl}</td>
                                  <td>
                                    {rec.verified ? (
                                      <span className="pill ok inline-flex items-center gap-1">
                                        <CheckCircle2 size={12} /> Verified
                                      </span>
                                    ) : (
                                      <div>
                                        <span className="pill wait inline-flex items-center gap-1">
                                          <Clock size={12} /> Pending
                                        </span>
                                        {rec.observedValue && (
                                          <span className="mt-0.5 block text-[0.68rem] text-[var(--muted)]">{rec.observedValue}</span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Clear "Where do I add these?" Provider Guide */}
                        <div className="rounded-2xl border border-[var(--primary)]/25 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
                              <HelpCircle size={16} className="text-[var(--primary)]" />
                              Where do I add these DNS records?
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {(Object.keys(REGISTRAR_GUIDES) as RegistrarKey[]).map((key) => (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => setRegistrar(key)}
                                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                    registrar === key
                                      ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--ink)]"
                                  }`}
                                >
                                  {REGISTRAR_GUIDES[key].label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="text-xs text-[var(--muted)]">
                            Add these records inside the website where you bought your domain (e.g., <strong>{REGISTRAR_GUIDES[registrar].label}</strong>) — or click <strong>Copy All Records for IT</strong> and send them to your IT / web administrator.
                          </p>
                          <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[var(--ink)]">
                            {REGISTRAR_GUIDES[registrar].steps.map((step) => (
                              <li key={step}>{step}</li>
                            ))}
                          </ol>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              className="btn slim"
                              disabled={verifying}
                              onClick={() => void handleVerifyDns()}
                            >
                              <RefreshCw size={14} className={verifying ? "animate-spin" : ""} />
                              {verifying ? "Checking live DNS…" : "Step 3 · Verify DNS Records"}
                            </button>
                            <button
                              type="button"
                              className="btn ghost slim"
                              onClick={() => {
                                const summary = [
                                  `DNS Records for ${liveWl.customDomain} (TechHubAfrica Managed Succession Portal):`,
                                  ...dnsRecords.map((r) => `- Type: ${r.type} | Host/Name: ${r.host} | Value: ${r.value} | TTL: ${r.ttl}`),
                                  `Target platform: ${PLATFORM_CNAME_TARGET}`,
                                ].join("\n");
                                void copyText("__all_dns__", summary);
                              }}
                            >
                              {copiedKey === "__all_dns__" ? <Check size={13} /> : <Copy size={13} />}
                              {copiedKey === "__all_dns__" ? "Copied DNS Instructions!" : "Copy All Records for IT Team"}
                            </button>
                          </div>
                        </div>

                        {liveWl.dnsCheckedAt && (
                          <p className="text-xs text-[var(--muted)]">
                            Last DNS check: {liveWl.dnsCheckedAt.replace("T", " ").slice(0, 19)} UTC
                            {liveWl.dnsLastMessage ? ` · ${liveWl.dnsLastMessage}` : ""}
                          </p>
                        )}
                      </div>
                    )}
                  </Panel>
                </>
              )}
            </div>
          )}

          {tab === "branding" && (
            <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
              <Panel title="White-Label Portal Identity" icon={<Sparkles size={15} />}>
                <form className="space-y-4" onSubmit={handleSaveBranding}>
                  <p className="text-xs text-[var(--muted)]">
                    Control what your staff see on the login screen, browser tab title, support links, and footer when they visit <strong>https://{activeDisplayHost}</strong>.
                  </p>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--line)] p-4">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                      checked={hidePlatformBranding}
                      onChange={(e) => setHidePlatformBranding(e.target.checked)}
                    />
                    <span>
                      <strong className="block text-sm">Remove &ldquo;Powered by TechHubAfrica&rdquo; badges</strong>
                      <span className="block text-xs text-[var(--muted)]">
                        Present the portal 100% under {orgName}&apos;s identity across sign-in screens, emails, and page footers.
                      </span>
                    </span>
                  </label>

                  <label className="field-label">
                    Custom Browser Tab &amp; Portal Title
                    <input
                      className="field"
                      value={customPortalTitle}
                      onChange={(e) => setCustomPortalTitle(e.target.value)}
                      placeholder={`${orgName} Succession Portal`}
                    />
                  </label>

                  <label className="field-label">
                    Custom Login Screen Headline
                    <input
                      className="field"
                      value={customLoginHeadline}
                      onChange={(e) => setCustomLoginHeadline(e.target.value)}
                      placeholder={`Sign in to ${orgName} Talent & Succession`}
                    />
                  </label>

                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="field-label">
                      Your Company Support Email
                      <input
                        className="field"
                        type="email"
                        value={customSupportEmail}
                        onChange={(e) => setCustomSupportEmail(e.target.value)}
                        placeholder={`hr@${liveWl.customDomain || "yourcompany.com"}`}
                      />
                    </label>
                    <label className="field-label">
                      Custom Portal Footer Copyright
                      <input
                        className="field"
                        value={customFooterText}
                        onChange={(e) => setCustomFooterText(e.target.value)}
                        placeholder={`© ${new Date().getFullYear()} ${orgName}. All rights reserved.`}
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button type="submit" className="btn" disabled={saving}>
                      <Sparkles size={15} /> {saving ? "Saving…" : "Save White-Label Branding"}
                    </button>
                    <Link href="/app/company-setup" className="btn ghost slim">
                      Edit Logo &amp; Colours →
                    </Link>
                  </div>
                </form>
              </Panel>

              {/* Live White-Label Portal Preview */}
              <Panel title="Live White-Label Preview" icon={<ExternalLink size={15} />}>
                <p className="mb-3 text-xs text-[var(--muted)]">
                  What your employees see when they open your branded address:
                </p>
                <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--bg)] shadow-sm">
                  {/* Mock Browser Bar */}
                  <div className="flex items-center gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                    <span className="flex gap-1">
                      <i className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      <i className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                      <i className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </span>
                    <div className="flex flex-1 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-[0.72rem]">
                      <Lock size={11} className="text-emerald-600" />
                      <span className="truncate font-semibold text-[var(--ink)]">https://{activeDisplayHost}/login</span>
                    </div>
                  </div>
                  {/* Mock Branded Login Card */}
                  <div className="p-5 text-center space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl text-sm font-bold text-white shadow" style={{ background: data.tenant.brand.primary || "#D76909" }}>
                      {orgLogo ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={orgLogo} alt={orgName} className="h-full w-full object-cover" />
                      ) : (
                        initials(orgName)
                      )}
                    </div>
                    <div>
                      <p className="text-[0.7rem] font-bold uppercase tracking-wider text-[var(--primary)]">
                        {customPortalTitle || `${orgName} Succession Portal`}
                      </p>
                      <h3 className="mt-1 text-lg font-bold">{customLoginHeadline || `Welcome to ${orgName}`}</h3>
                    </div>
                    <div className="mx-auto max-w-xs space-y-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-left text-xs text-[var(--muted)]">
                      <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5">Username / Work email</div>
                      <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5">••••••••••••</div>
                      <div className="rounded-lg py-1.5 text-center font-bold text-white" style={{ background: data.tenant.brand.primary || "#D76909" }}>Sign In</div>
                    </div>
                    <div className="border-t border-[var(--line)] pt-2.5 text-[0.68rem] text-[var(--muted)]">
                      <p>{customFooterText || `© ${new Date().getFullYear()} ${orgName}. All rights reserved.`}</p>
                      {customSupportEmail && <p className="mt-0.5">Need help? {customSupportEmail}</p>}
                      {!hidePlatformBranding && <p className="mt-0.5 opacity-75">Powered by TechHubAfrica</p>}
                    </div>
                  </div>
                </div>
              </Panel>
            </div>
          )}

          {tab === "plans" && (
            <Panel title="Plan Domain & White-Labelling Tiers">
              <PlanDomainTierGrid currentTier={tier} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function PlanDomainTierGrid({ currentTier }: { currentTier: "shared" | "subdomain" | "custom_domain" }) {
  const tiers = [
    {
      key: "shared" as const,
      name: "Standard Plan",
      hostExample: PLATFORM_DEFAULT_HOST,
      description: `Hosted on ${PLATFORM_DEFAULT_HOST}. Restricted to the shared platform domain.`,
      highlights: [
        `URL: https://${PLATFORM_DEFAULT_HOST}`,
        "Company Setup (logo, colours, terminology)",
        "No custom subdomain or own-domain DNS",
      ],
    },
    {
      key: "subdomain" as const,
      name: "Premium Plan",
      hostExample: `sam.${PLATFORM_BASE_DOMAIN}`,
      description: `Choose your own company subdomain attached to ${PLATFORM_BASE_DOMAIN}.`,
      highlights: [
        `URL: https://yourcompany.${PLATFORM_BASE_DOMAIN}`,
        "Instant branded subdomain — zero DNS setup",
        "No external custom domain white-labelling",
      ],
    },
    {
      key: "custom_domain" as const,
      name: "Comprehensive Plan",
      hostExample: "samsuccession.com",
      description: "Use your own domain (e.g. samsuccession.com or succession.ghipps.com) so visitors only see your brand while TechHubAfrica manages everything behind the scenes.",
      highlights: [
        "Full White Labelling & Guided DNS Record System",
        "Live CNAME, A & TXT DNS verification + Managed HTTPS/SSL",
        "Remove all TechHubAfrica platform branding",
      ],
    },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {tiers.map((item) => {
        const active = currentTier === item.key;
        return (
          <article
            key={item.key}
            className={`rounded-2xl border p-4 ${
              active
                ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_7%,var(--surface))]"
                : "border-[var(--line)] bg-[var(--surface)]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold">{item.name}</h3>
              {active && <span className="pill ok">Current</span>}
            </div>
            <code className="mt-2 inline-block rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
              {item.hostExample}
            </code>
            <p className="mt-2 text-xs text-[var(--muted)]">{item.description}</p>
            <ul className="mt-3 space-y-1 text-xs">
              {item.highlights.map((h) => (
                <li key={h} className="flex items-start gap-1.5">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[var(--success)]" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </article>
        );
      })}
    </div>
  );
}
