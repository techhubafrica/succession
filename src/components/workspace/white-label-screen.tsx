"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Globe2,
  Lock,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { saveWhiteLabelAction } from "@/lib/suite-actions";
import { LineTabs, PageHead, Panel, StatTiles } from "@/components/workspace/console";
import { planDomainTier } from "@/lib/payment-types";
import {
  PLATFORM_BASE_DOMAIN,
  PLATFORM_CNAME_TARGET,
  PLATFORM_DEFAULT_HOST,
  defaultWhiteLabelConfig,
} from "@/lib/white-label";
import { useWorkspace } from "@/components/workspace/state";

export function WhiteLabelScreen() {
  const { data, setData, user, orgName, activePlan } = useWorkspace();
  const wl = data.tenant.settings?.whiteLabel ?? defaultWhiteLabelConfig();
  const tier = planDomainTier(activePlan);
  const isComprehensive = tier === "custom_domain";
  const isAdmin = user.role === "institution_admin";

  const [tab, setTab] = useState("dns");
  const [serviceModel, setServiceModel] = useState<"managed_service" | "self_owned">(wl.serviceModel ?? "managed_service");
  const [customDomain, setCustomDomain] = useState(wl.customDomain ?? "");
  const [subdomainSlug, setSubdomainSlug] = useState(wl.subdomainSlug ?? "");
  const [hidePlatformBranding, setHidePlatformBranding] = useState(Boolean(wl.hidePlatformBranding));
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

  async function handleSaveDomain(event: React.FormEvent) {
    event.preventDefault();
    if (!isComprehensive || !isAdmin) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveWhiteLabelAction({
        serviceModel,
        customDomain,
        subdomainSlug,
      });
      if (!res.ok) {
        setError(res.error ?? "Could not save domain configuration.");
      } else {
        setData(res.snapshot);
        setNotice(
          customDomain.trim()
            ? `DNS records generated for ${res.snapshot.tenant.settings?.whiteLabel?.customDomain}. Add these records at your DNS provider, then click Verify DNS Records.`
            : "Domain configuration updated.",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save domain configuration.");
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

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Globe2 size={22} />}
        title="White Labelling & Custom Domain DNS"
        subtitle="Connect your company domain or subdomain (e.g. succession.ghipps.com or samsuccession.com) pointed to TechHubAfrica managed infrastructure."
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
        { label: "Service Mode", value: liveWl.serviceModel === "self_owned" ? "Own System" : "TechHub Managed", tone: "blue" },
        { label: "DNS Status", value: liveWl.dnsStatus === "verified" ? "Verified" : liveWl.dnsStatus === "pending_dns" ? "Pending DNS" : "Not Set", tone: liveWl.dnsStatus === "verified" ? "green" : "amber" },
        { label: "SSL Certificate", value: liveWl.sslStatus === "active" ? "Active (HTTPS)" : "Pending", tone: liveWl.sslStatus === "active" ? "green" : "teal" },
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
                White labelling — including connecting your own domain (e.g. <strong>samsuccession.com</strong> or <strong>succession.ghipps.com</strong>), automated DNS record verification, managed SSL, and platform brand removal — is available exclusively on the <strong>Comprehensive</strong> plan.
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

          {tab === "dns" && (
            <div className="space-y-4">
              <Panel title="1. Service Model & Domain Configuration" icon={<Server size={15} />}>
                <form className="space-y-4" onSubmit={handleSaveDomain}>
                  <div className="grid gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setServiceModel("managed_service")}
                      className={`rounded-2xl border p-4 text-left transition ${
                        serviceModel === "managed_service"
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                          : "border-[var(--line)] bg-[var(--surface)]"
                      }`}
                    >
                      <p className="font-bold">Managed by TechHubAfrica (Recommended)</p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Point your company domain (e.g. <code>succession.ghipps.com</code> or <code>samsuccession.com</code>) via DNS to TechHubAfrica. We manage hosting, SSL, backups, and upgrades.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setServiceModel("self_owned")}
                      className={`rounded-2xl border p-4 text-left transition ${
                        serviceModel === "self_owned"
                          ? "border-[var(--primary)] bg-[color-mix(in_oklab,var(--primary)_8%,var(--surface))]"
                          : "border-[var(--line)] bg-[var(--surface)]"
                      }`}
                    >
                      <p className="font-bold">Own the System (Dedicated / Self-Hosted)</p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Full ownership handover on your own infrastructure and domain with optional TechHubAfrica enterprise SLA support.
                      </p>
                    </button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="field-label">
                      Custom Domain or Subdomain
                      <input
                        className="field"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        placeholder="e.g. succession.ghipps.com or samsuccession.com"
                      />
                      <span className="mt-1 block text-xs text-[var(--muted)]">
                        Enter a subdomain like <code>succession.yourcompany.com</code> or apex domain like <code>samsuccession.com</code>.
                      </span>
                    </label>
                    <label className="field-label">
                      Fallback TechHubAfrica Subdomain (optional)
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          className="field"
                          value={subdomainSlug}
                          onChange={(e) => setSubdomainSlug(e.target.value)}
                          placeholder="e.g. sam"
                        />
                        <span className="shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-2.5 py-2 text-xs font-semibold text-[var(--muted)]">
                          .{PLATFORM_BASE_DOMAIN}
                        </span>
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" className="btn" disabled={saving}>
                      <Sparkles size={15} /> {saving ? "Saving…" : "Save Domain & Generate DNS Records"}
                    </button>
                    {liveWl.customDomain && (
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={verifying}
                        onClick={() => void handleVerifyDns()}
                      >
                        <RefreshCw size={14} className={verifying ? "animate-spin" : ""} />
                        {verifying ? "Checking live DNS…" : "Verify DNS Records"}
                      </button>
                    )}
                  </div>
                </form>
              </Panel>

              <Panel
                title="2. DNS Records to Configure at Your Registrar"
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
                    Enter your custom domain above (for example, <strong>succession.ghipps.com</strong> or <strong>samsuccession.com</strong>) and click <strong>Save Domain &amp; Generate DNS Records</strong>. The required CNAME, A, and TXT records will appear here automatically.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-[var(--muted)]">
                      Sign in to your domain registrar (Cloudflare, Namecheap, GoDaddy, Route 53, cPanel, etc.) and add the exact records below. Traffic will point to <strong>{PLATFORM_CNAME_TARGET}</strong> so TechHubAfrica manages the system seamlessly under your domain.
                    </p>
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
                    {liveWl.dnsCheckedAt && (
                      <p className="text-xs text-[var(--muted)]">
                        Last DNS check: {liveWl.dnsCheckedAt.replace("T", " ").slice(0, 19)} UTC
                        {liveWl.dnsLastMessage ? ` · ${liveWl.dnsLastMessage}` : ""}
                      </p>
                    )}
                  </div>
                )}
              </Panel>
            </div>
          )}

          {tab === "branding" && (
            <Panel title="White-Label Experience Controls" icon={<Sparkles size={15} />}>
              <form className="space-y-4" onSubmit={handleSaveBranding}>
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--line)] p-4">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                    checked={hidePlatformBranding}
                    onChange={(e) => setHidePlatformBranding(e.target.checked)}
                  />
                  <span>
                    <strong className="block text-sm">Hide TechHubAfrica / Aegis platform branding</strong>
                    <span className="block text-xs text-[var(--muted)]">
                      Present the system exclusively under {orgName}&apos;s brand across portals, emails, and headers.
                    </span>
                  </span>
                </label>

                <div className="grid gap-3 md:grid-cols-2">
                  <label className="field-label">
                    Custom White-Label Support Email
                    <input
                      className="field"
                      type="email"
                      value={customSupportEmail}
                      onChange={(e) => setCustomSupportEmail(e.target.value)}
                      placeholder={`support@${liveWl.customDomain || "yourcompany.com"}`}
                    />
                  </label>
                  <label className="field-label">
                    Custom Portal Footer Text
                    <input
                      className="field"
                      value={customFooterText}
                      onChange={(e) => setCustomFooterText(e.target.value)}
                      placeholder={`© ${new Date().getFullYear()} ${orgName}. All rights reserved.`}
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button type="submit" className="btn" disabled={saving}>
                    {saving ? "Saving…" : "Save White-Label Branding"}
                  </button>
                  <Link href="/app/company-setup" className="btn ghost">
                    Edit Logo, Colours &amp; Fonts in Company Setup →
                  </Link>
                </div>
              </form>
            </Panel>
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
        "Custom branded subdomain managed automatically",
        "No external custom domain white-labelling",
      ],
    },
    {
      key: "custom_domain" as const,
      name: "Comprehensive Plan",
      hostExample: "samsuccession.com",
      description: "Connect your own domain or company subdomain (e.g. succession.ghipps.com or samsuccession.com) while TechHubAfrica manages the system.",
      highlights: [
        "Full White Labelling & DNS Record System",
        "Live CNAME, A & TXT DNS verification + SSL",
        "Option for TechHubAfrica Managed Service or System Ownership",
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
