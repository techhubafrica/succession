"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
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
  PLATFORM_ORIGIN_IP,
  defaultWhiteLabelConfig,
} from "@/lib/white-label";
import { useWorkspace } from "@/components/workspace/state";

type RegistrarGuide = {
  id: string;
  label: string;
  group: "Popular Global Registrars" | "African & Regional Hosting" | "Cloud & Developer DNS" | "Other";
  urlHint?: string;
  steps: string[];
};

const REGISTRAR_GUIDES: RegistrarGuide[] = [
  // Popular Global Registrars
  {
    id: "cloudflare",
    label: "Cloudflare",
    group: "Popular Global Registrars",
    urlHint: "dash.cloudflare.com",
    steps: [
      "Sign in to dash.cloudflare.com and click your domain name.",
      "Open DNS → Records in the left sidebar, then click Add record.",
      "Add each record (Type, Name/Host, Target/IPv4/Content) from the table above.",
      "Set Proxy status to DNS only (grey cloud) while verifying so DNS & SSL checks read the exact record.",
      "Click Save, wait 1–5 minutes, then click Step 3 · Verify DNS Records below.",
    ],
  },
  {
    id: "godaddy",
    label: "GoDaddy",
    group: "Popular Global Registrars",
    urlHint: "dcc.godaddy.com",
    steps: [
      "Sign in to your GoDaddy Domain Portfolio and click your domain name.",
      "Click DNS → DNS Records → Add New Record.",
      "Select the Type (A, CNAME, or TXT), paste the exact Name (Host) and Value from the table above, and leave TTL on Default.",
      "If GoDaddy already has an A record for '@' (Parked), edit or delete it so it does not conflict.",
      "Click Save, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "namecheap",
    label: "Namecheap",
    group: "Popular Global Registrars",
    urlHint: "ap.www.namecheap.com",
    steps: [
      "Sign in to Namecheap → Domain List → click Manage next to your domain.",
      "Open the Advanced DNS tab.",
      "Remove any conflicting URL Redirect or Parking Page records on '@' or 'www'.",
      "Click Add New Record for each row above (A Record, CNAME Record, TXT Record) with TTL set to Automatic.",
      "Click the green checkmark to save, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "hostinger",
    label: "Hostinger (hPanel)",
    group: "Popular Global Registrars",
    urlHint: "hpanel.hostinger.com",
    steps: [
      "Log in to Hostinger hPanel → Domains → click Manage next to your domain.",
      "Open DNS / Nameservers → DNS Records.",
      "Enter each Type (A, CNAME, TXT), Name, and Points to / Target from the table above.",
      "Click Add Record for each entry (delete any old conflicting '@' A record if present).",
      "Wait 5–15 minutes for propagation, then click Verify DNS Records.",
    ],
  },
  {
    id: "cpanel",
    label: "cPanel / WHM DNS Zone Editor",
    group: "Popular Global Registrars",
    urlHint: "yourdomain.com/cpanel",
    steps: [
      "Log in to your hosting cPanel (or ask your IT / hosting provider).",
      "Under Domains, click Zone Editor → click Manage beside your domain.",
      "Click + Add Record and add each A, CNAME, and TXT record from the table above.",
      "For Name, cPanel often accepts '@' or your full domain (e.g. succession.yourcompany.com.).",
      "Click Save Record, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "squarespace",
    label: "Squarespace Domains (formerly Google Domains)",
    group: "Popular Global Registrars",
    urlHint: "account.squarespace.com/domains",
    steps: [
      "Sign in to Squarespace Domains and click your domain.",
      "Open DNS → DNS Settings → scroll to Custom Records and click Add Record.",
      "Enter the Host, Type (A, CNAME, or TXT), and Data (Value) from the table above.",
      "Click Save, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "porkbun",
    label: "Porkbun",
    group: "Popular Global Registrars",
    urlHint: "porkbun.com/account/domainsSpeedy",
    steps: [
      "Log in to Porkbun → Domain Management → click DNS next to your domain.",
      "Add each record by selecting Type (A, CNAME, TXT), entering Host and Answer from the table above.",
      "Remove any default Porkbun ALIAS/CNAME parking records that conflict.",
      "Click Add, wait 5–10 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "bluehost",
    label: "Bluehost",
    group: "Popular Global Registrars",
    urlHint: "my.bluehost.com",
    steps: [
      "Log in to Bluehost → Domains → select your domain → click DNS.",
      "Click Add Record for each A, CNAME, and TXT record listed above.",
      "Paste the Host Record and Points To / TXT Value, keep default TTL, and click Save.",
      "Wait 10–20 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "hostgator",
    label: "HostGator",
    group: "Popular Global Registrars",
    urlHint: "portal.hostgator.com",
    steps: [
      "Log in to the HostGator Customer Portal → Domains → click your domain → DNS Records (or open cPanel Zone Editor).",
      "Add each A, CNAME, and TXT record from the table above.",
      "Save changes, wait 10–20 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "dreamhost",
    label: "DreamHost",
    group: "Popular Global Registrars",
    urlHint: "panel.dreamhost.com",
    steps: [
      "Log in to DreamHost Panel → Websites → Manage Websites → DNS (or Domains → Manage Domains → DNS).",
      "Click Add Record and add each A, CNAME, and TXT entry from the table above.",
      "Save changes, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "ionos",
    label: "IONOS (1&1)",
    group: "Popular Global Registrars",
    urlHint: "my.ionos.com",
    steps: [
      "Sign in to IONOS → Domains & SSL → click the gear icon next to your domain → DNS.",
      "Click Add Record and choose A, CNAME, or TXT.",
      "Paste the Host Name and Points To / Value from the table above and click Save.",
      "Wait 10–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "domain_com",
    label: "Domain.com",
    group: "Popular Global Registrars",
    urlHint: "domain.com/my-account",
    steps: [
      "Log in to Domain.com → Manage Domain → DNS & Nameservers.",
      "Click Add DNS Record for each A, CNAME, and TXT entry above.",
      "Save records, wait 10–20 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "network_solutions",
    label: "Network Solutions",
    group: "Popular Global Registrars",
    urlHint: "networksolutions.com",
    steps: [
      "Sign in to Network Solutions → Domain Name → Manage → Advanced Tools → Manage DNS Records.",
      "Add or edit the A, CNAME (Host Aliases), and TXT records matching the table above.",
      "Confirm and Save, wait 15–30 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "hover",
    label: "Hover",
    group: "Popular Global Registrars",
    urlHint: "hover.com/control_panel",
    steps: [
      "Sign in to Hover → click your domain → open the DNS tab.",
      "Click Add a Record for each A, CNAME, and TXT record above.",
      "Click Add Record to save, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "dynadot",
    label: "Dynadot",
    group: "Popular Global Registrars",
    urlHint: "dynadot.com",
    steps: [
      "Sign in to Dynadot → My Domains → Manage Domains → click DNS Settings.",
      "Choose Dynadot DNS and add each A, CNAME, and TXT record from the table above.",
      "Click Save DNS, wait 10–15 minutes, then click Verify DNS Records.",
    ],
  },

  // African & Regional Hosting
  {
    id: "african_cpanel",
    label: "GhanaWebHost / StormerHost / Truehost / Whogohost / QServers",
    group: "African & Regional Hosting",
    steps: [
      "Log in to your client portal (GhanaWebHost, StormerHost, Truehost, Whogohost, QServers, or similar).",
      "Open My Domains → Manage Domain → DNS Management (or open cPanel → Zone Editor).",
      "Add each A, CNAME, and TXT record shown in the table above.",
      "Save changes (if DNS Management is not active, make sure your domain uses the host's default nameservers or Cloudflare).",
      "Wait 10–20 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "gh_nic",
    label: ".GH / Afriregister / Regional NIC Registrar",
    group: "African & Regional Hosting",
    steps: [
      "If your .com.gh / .org.gh / .edu.gh domain is registered directly with Ghana.com or a local NIC registrar:",
      "Recommended: Create a free Cloudflare account, add your domain, and update your .GH nameservers to Cloudflare's two nameservers.",
      "Alternatively, open your web host's cPanel → Zone Editor and add each A, CNAME, and TXT record listed above.",
      "Once added, wait 15–30 minutes and click Verify DNS Records.",
    ],
  },

  // Cloud & Developer DNS
  {
    id: "aws_route53",
    label: "Amazon AWS Route 53",
    group: "Cloud & Developer DNS",
    urlHint: "console.aws.amazon.com/route53",
    steps: [
      "Open AWS Console → Route 53 → Hosted zones → click your domain.",
      "Click Create record for each A, CNAME, and TXT entry in the table above.",
      "Keep Routing policy as Simple routing and click Create records.",
      "Wait 1–5 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "google_cloud_dns",
    label: "Google Cloud DNS",
    group: "Cloud & Developer DNS",
    urlHint: "console.cloud.google.com/net-services/dns",
    steps: [
      "Open Google Cloud Console → Network Services → Cloud DNS → select your zone.",
      "Click Add Standard for each A, CNAME, and TXT record listed above.",
      "Ensure CNAME targets end with a trailing dot if required by Cloud DNS (e.g. succession.techhubafrica.org.).",
      "Click Create, wait 2–5 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "azure_dns",
    label: "Microsoft Azure DNS / Microsoft 365 Admin",
    group: "Cloud & Developer DNS",
    urlHint: "portal.azure.com",
    steps: [
      "In Azure Portal → DNS zones (or Microsoft 365 Admin Center → Settings → Domains → DNS records).",
      "Click + Record set / + Add record for each A, CNAME, and TXT record above.",
      "Save all records, wait 5–15 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "digitalocean",
    label: "DigitalOcean Networking",
    group: "Cloud & Developer DNS",
    urlHint: "cloud.digitalocean.com/networking/domains",
    steps: [
      "Open DigitalOcean Control Panel → Networking → Domains → click your domain.",
      "Choose A, CNAME, or TXT tabs and enter Hostname and Value from the table above.",
      "Click Create Record for each row, wait 5 minutes, then click Verify DNS Records.",
    ],
  },
  {
    id: "vercel_netlify",
    label: "Vercel DNS / Netlify DNS",
    group: "Cloud & Developer DNS",
    steps: [
      "Open your Vercel Dashboard → Domains (or Netlify → Domains → DNS panel) and select your domain.",
      "Add each A, CNAME, and TXT record from the table above under DNS Records.",
      "Save changes, wait 2–5 minutes, then click Verify DNS Records.",
    ],
  },

  // Generic / Other
  {
    id: "other",
    label: "Other / Custom DNS Provider (Generic Instructions)",
    group: "Other",
    steps: [
      "Log in to the website where you purchased your domain (or wherever your domain's nameservers are managed).",
      "Navigate to DNS Settings, DNS Records, Advanced DNS, or Zone Editor.",
      "For each row in the table above, click Add Record and match the exact Type (A, CNAME, TXT), Host/Name, and Value/Target.",
      "Remove any conflicting parking/default A or CNAME record on the same Host.",
      "Save changes, allow 5–30 minutes for global DNS propagation, and click Step 3 · Verify DNS Records below.",
    ],
  },
];

const REGISTRAR_GROUPS: RegistrarGuide["group"][] = [
  "Popular Global Registrars",
  "African & Regional Hosting",
  "Cloud & Developer DNS",
  "Other",
];

type SubdomainCheckState = {
  live: boolean;
  host: string;
  observedIps: string[];
  message: string;
  portalPath: string;
} | null;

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
  const [registrarId, setRegistrarId] = useState<string>("cloudflare");
  const [hidePlatformBranding, setHidePlatformBranding] = useState(Boolean(wl.hidePlatformBranding));
  const [customPortalTitle, setCustomPortalTitle] = useState(wl.customPortalTitle ?? `${orgName} Succession Portal`);
  const [customLoginHeadline, setCustomLoginHeadline] = useState(wl.customLoginHeadline ?? `Welcome to ${orgName}`);
  const [customSupportEmail, setCustomSupportEmail] = useState(wl.customSupportEmail ?? "");
  const [customFooterText, setCustomFooterText] = useState(wl.customFooterText ?? "");
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [checkingSubdomain, setCheckingSubdomain] = useState(false);
  const [subdomainCheck, setSubdomainCheck] = useState<SubdomainCheckState>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  const activeRegistrar = REGISTRAR_GUIDES.find((g) => g.id === registrarId) ?? REGISTRAR_GUIDES[0];

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(""), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function checkSubdomainLiveStatus() {
    if (!isAdmin || checkingSubdomain) return;
    setCheckingSubdomain(true);
    setError("");
    try {
      const res = await fetch("/api/workspace/white-label/verify-dns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ mode: "subdomain" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error || "Could not check subdomain DNS status.");
      } else {
        setSubdomainCheck({
          live: Boolean(json.live),
          host: String(json.host || ""),
          observedIps: Array.isArray(json.observedIps) ? json.observedIps : [],
          message: String(json.message || ""),
          portalPath: String(json.portalPath || ""),
        });
      }
    } catch {
      setError("Could not reach the DNS verification service. Please try again.");
    } finally {
      setCheckingSubdomain(false);
    }
  }

  async function handleSaveSubdomain(event: React.FormEvent) {
    event.preventDefault();
    if (!isComprehensive || !isAdmin) return;
    setSaving(true);
    setError("");
    setNotice("");
    setSubdomainCheck(null);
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
            ? `Subdomain saved as ${savedSlug}.${PLATFORM_BASE_DOMAIN}. Checking live DNS routing now…`
            : `Reset to default TechHubAfrica address https://${PLATFORM_DEFAULT_HOST}.`,
        );
        if (savedSlug) {
          void checkSubdomainLiveStatus();
        }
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
            ? `DNS records generated for ${savedDomain}! Choose your domain registrar in Step 2 below, add the records, then click Verify DNS Records.`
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
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ mode: "custom_domain" }),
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
        setNotice("White-label branding saved! Your portal title, login screen, and workspace header now reflect these settings.");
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
  const savedSlug = (liveWl.subdomainSlug ?? "").trim();
  const dnsRecords = liveWl.dnsRecords ?? [];
  const verifiedRecords = dnsRecords.filter((r) => r.verified).length;
  const activeDisplayHost =
    domainMode === "custom_domain" && (customDomain.trim() || liveWl.customDomain)
      ? (customDomain.trim() || liveWl.customDomain || PLATFORM_DEFAULT_HOST)
      : (subdomainSlug.trim() || savedSlug)
        ? `${(subdomainSlug.trim() || savedSlug)}.${PLATFORM_BASE_DOMAIN}`
        : PLATFORM_DEFAULT_HOST;

  return (
    <div className="console-page studio-page">
      <PageHead
        icon={<Globe2 size={22} />}
        title="White Labelling & Custom Domain"
        subtitle="Present the platform exclusively under your own company domain (e.g. samsuccession.com or succession.yourcompany.com) while TechHubAfrica manages everything behind the scenes."
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {savedSlug && (
              <a
                href={`/portal/${savedSlug}`}
                target="_blank"
                rel="noreferrer"
                className="btn ghost slim"
              >
                <ExternalLink size={14} /> Open White-Label Portal
              </a>
            )}
            <Link href="/app/company-setup" className="btn ghost slim">
              Company Setup →
            </Link>
            {!isComprehensive && (
              <Link href="/app/billing" className="btn slim">
                <CreditCard size={14} /> Upgrade to Comprehensive
              </Link>
            )}
          </div>
        )}
      />

      <StatTiles items={[
        { label: "Current Plan", value: activePlan.name, note: isComprehensive ? "White label unlocked" : "Comprehensive required", tone: isComprehensive ? "green" : "amber" },
        { label: "Active Mode", value: domainMode === "custom_domain" ? "Custom Domain" : "TechHub Subdomain", note: "Managed by TechHubAfrica", tone: "blue" },
        {
          label: "DNS Status",
          value:
            domainMode === "techhub_subdomain"
              ? subdomainCheck
                ? subdomainCheck.live
                  ? "Live"
                  : "Needs Wildcard DNS"
                : savedSlug
                  ? "Saved · Click Check"
                  : "Not Set"
              : liveWl.dnsStatus === "verified"
                ? "Verified"
                : liveWl.dnsStatus === "pending_dns"
                  ? "Pending DNS"
                  : "Not Set",
          tone:
            (domainMode === "techhub_subdomain" && subdomainCheck?.live) || liveWl.dnsStatus === "verified"
              ? "green"
              : "amber",
        },
        { label: "HTTPS / SSL", value: liveWl.sslStatus === "active" || subdomainCheck?.live ? "Active (HTTPS)" : "Pending Routing", tone: liveWl.sslStatus === "active" || subdomainCheck?.live ? "green" : "teal" },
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
            <Link href="/app/billing" className="btn">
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
                      Your own branded address under <strong>.{PLATFORM_BASE_DOMAIN}</strong> (plus an instant branded portal link at <code>/portal/yourcompany</code>).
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
                      Pick a short name for your company. Saving links both your instant white-label portal URL and your <strong>.{PLATFORM_BASE_DOMAIN}</strong> subdomain.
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
                        <Sparkles size={15} /> {saving ? "Saving…" : "Save Subdomain"}
                      </button>
                      {savedSlug && (
                        <button
                          type="button"
                          className="btn ghost"
                          disabled={checkingSubdomain}
                          onClick={() => void checkSubdomainLiveStatus()}
                        >
                          <RefreshCw size={14} className={checkingSubdomain ? "animate-spin" : ""} />
                          {checkingSubdomain ? "Checking DNS…" : "Check Live Subdomain"}
                        </button>
                      )}
                    </div>

                    {savedSlug && (
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/[0.06] p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              Instant White-Label Portal (Works Now)
                            </span>
                            <span className="pill ok">Live</span>
                          </div>
                          <code className="block break-all rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--primary)]">
                            https://{PLATFORM_DEFAULT_HOST}/portal/{savedSlug}
                          </code>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <a href={`/portal/${savedSlug}`} target="_blank" rel="noreferrer" className="btn slim !text-xs">
                              <ExternalLink size={12} /> Open Portal
                            </a>
                            <button
                              type="button"
                              className="btn ghost slim !text-xs"
                              onClick={() => void copyText("__instant_portal__", `https://${PLATFORM_DEFAULT_HOST}/portal/${savedSlug}`)}
                            >
                              {copiedKey === "__instant_portal__" ? <Check size={12} /> : <Copy size={12} />}
                              {copiedKey === "__instant_portal__" ? "Copied!" : "Copy Link"}
                            </button>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)]/60 p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                              Branded Subdomain Address
                            </span>
                            {subdomainCheck && (
                              <span className={`pill ${subdomainCheck.live ? "ok" : "wait"}`}>
                                {subdomainCheck.live ? "DNS Live" : "Awaiting Wildcard DNS"}
                              </span>
                            )}
                          </div>
                          <code className="block break-all rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)]">
                            https://{savedSlug}.{PLATFORM_BASE_DOMAIN}
                          </code>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <a href={`https://${savedSlug}.${PLATFORM_BASE_DOMAIN}`} target="_blank" rel="noreferrer" className="btn ghost slim !text-xs">
                              <ExternalLink size={12} /> Visit Subdomain
                            </a>
                            <button
                              type="button"
                              className="btn ghost slim !text-xs"
                              disabled={checkingSubdomain}
                              onClick={() => void checkSubdomainLiveStatus()}
                            >
                              <RefreshCw size={12} className={checkingSubdomain ? "animate-spin" : ""} /> Test DNS
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Clear diagnostic when wildcard *.techhubafrica.org DNS is not yet configured */}
                    {subdomainCheck && !subdomainCheck.live && (
                      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/[0.08] p-4 space-y-2.5 text-xs">
                        <p className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300">
                          <AlertTriangle size={16} className="shrink-0" />
                          Why https://{subdomainCheck.host} isn&apos;t loading yet
                        </p>
                        <p className="leading-relaxed text-[var(--ink)]">
                          Your subdomain is saved in the application, but DNS for <strong>*.{PLATFORM_BASE_DOMAIN}</strong> is not pointing to the server yet. Complete this <strong>one-time server setup</strong> on TechHubAfrica&apos;s Cloudflare + cPanel so <em>every</em> company subdomain works automatically:
                        </p>
                        <ol className="list-decimal space-y-1.5 pl-5 leading-relaxed text-[var(--ink)]">
                          <li>
                            <strong>Cloudflare DNS ({PLATFORM_BASE_DOMAIN}):</strong> Add an <code>A</code> record with Name <code>*</code> pointing to <code>{PLATFORM_ORIGIN_IP}</code> (Proxied — orange cloud, SSL Full).
                          </li>
                          <li>
                            <strong>cPanel → Domains:</strong> Create a wildcard subdomain <code>*.{PLATFORM_BASE_DOMAIN}</code> pointing its document root to <code>public_html/succession.{PLATFORM_BASE_DOMAIN}</code> (the same proxy folder as <code>{PLATFORM_DEFAULT_HOST}</code>).
                          </li>
                          <li>
                            Click <strong>Check Live Subdomain</strong> above to confirm it is live!
                          </li>
                        </ol>
                      </div>
                    )}

                    {subdomainCheck && subdomainCheck.live && (
                      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 size={15} className="mr-1.5 inline" />
                        {subdomainCheck.message}
                      </div>
                    )}
                  </form>
                </Panel>
              )}

              {/* OPTION B: Custom Domain + Comprehensive Registrar Dropdown */}
              {domainMode === "custom_domain" && (
                <>
                  <Panel title="Step 1 · Enter Your Custom Domain" icon={<Globe2 size={15} />}>
                    <form className="space-y-4" onSubmit={handleSaveCustomDomain}>
                      <p className="text-sm text-[var(--muted)]">
                        Type the exact domain or company subdomain you want your people to see in their browser (for example <strong>samsuccession.com</strong> or <strong>succession.ghipps.com</strong>). TechHubAfrica will run and manage the entire platform seamlessly behind it.
                      </p>
                      <div className="flex flex-wrap items-end gap-3">
                        <label className="field-label w-full min-w-0 flex-1 sm:min-w-[260px]">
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
                        Enter your custom domain in Step 1 above and click <strong>Save Domain &amp; Generate DNS Records</strong>. Your personalized DNS records and provider-specific instructions will appear here.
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
                              {dnsRecords.map((rec) => {
                                const displayValue = rec.type === "A" && rec.value === "185.199.108.153" ? PLATFORM_ORIGIN_IP : rec.value;
                                return (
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
                                      <code className="break-all rounded bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">{displayValue}</code>
                                      <button
                                        type="button"
                                        className="icon-btn grid h-7 w-7 shrink-0"
                                        aria-label={`Copy value ${displayValue}`}
                                        onClick={() => void copyText(`${rec.id}-val`, displayValue)}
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
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Comprehensive Registrar / DNS Provider Dropdown Guide */}
                        <div className="rounded-2xl border border-[var(--primary)]/25 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))] p-4 space-y-3.5">
                          <div className="grid gap-3 md:grid-cols-[1fr_minmax(260px,340px)] md:items-end">
                            <div>
                              <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
                                <HelpCircle size={16} className="text-[var(--primary)]" />
                                Where do I add these DNS records?
                              </p>
                              <p className="mt-1 text-xs text-[var(--muted)]">
                                Select where your domain was registered or where its DNS is managed to see exact step-by-step instructions.
                              </p>
                            </div>
                            <label className="field-label">
                              Choose Your Domain / DNS Provider
                              <select
                                className="field text-xs font-semibold"
                                value={registrarId}
                                onChange={(e) => setRegistrarId(e.target.value)}
                              >
                                {REGISTRAR_GROUPS.map((group) => (
                                  <optgroup key={group} label={group}>
                                    {REGISTRAR_GUIDES.filter((g) => g.group === group).map((guide) => (
                                      <option key={guide.id} value={guide.id}>
                                        {guide.label}
                                      </option>
                                    ))}
                                  </optgroup>
                                ))}
                              </select>
                            </label>
                          </div>

                          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[var(--primary)]">
                                {activeRegistrar.label} Setup Steps
                              </p>
                              {activeRegistrar.urlHint && (
                                <span className="font-mono text-[0.7rem] text-[var(--muted)]">
                                  {activeRegistrar.urlHint}
                                </span>
                              )}
                            </div>
                            <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[var(--ink)]">
                              {activeRegistrar.steps.map((step) => (
                                <li key={step}>{step}</li>
                              ))}
                            </ol>
                          </div>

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
                                  ...dnsRecords.map((r) => {
                                    const val = r.type === "A" && r.value === "185.199.108.153" ? PLATFORM_ORIGIN_IP : r.value;
                                    return `- Type: ${r.type} | Host/Name: ${r.host} | Value: ${val} | TTL: ${r.ttl}`;
                                  }),
                                  `Provider selected: ${activeRegistrar.label}`,
                                  `Target platform: ${PLATFORM_CNAME_TARGET} (Origin IP: ${PLATFORM_ORIGIN_IP})`,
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
                    Control what your staff see on the login screen, browser tab title, workspace AI assistant, support links, and footer when they visit <strong>https://{activeDisplayHost}</strong>.
                  </p>

                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--line)] p-4">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded accent-[var(--primary)]"
                      checked={hidePlatformBranding}
                      onChange={(e) => setHidePlatformBranding(e.target.checked)}
                    />
                    <span>
                      <strong className="block text-sm">Remove &ldquo;Powered by TechHubAfrica&rdquo; branding</strong>
                      <span className="block text-xs text-[var(--muted)]">
                        Present the portal 100% under {orgName}&apos;s identity across sign-in screens, browser tab titles, AI assistant labels, and page footers.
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
                    {savedSlug && (
                      <a href={`/portal/${savedSlug}`} target="_blank" rel="noreferrer" className="btn ghost slim">
                        <ExternalLink size={13} /> Preview Live Login Portal
                      </a>
                    )}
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
        "Instant branded portal link + custom subdomain",
        "No external custom domain white-labelling",
      ],
    },
    {
      key: "custom_domain" as const,
      name: "Comprehensive Plan",
      hostExample: "samsuccession.com",
      description: "Use your own domain (e.g. samsuccession.com or succession.ghipps.com) so visitors only see your brand while TechHubAfrica manages everything behind the scenes.",
      highlights: [
        "Full White Labelling & 22-Provider DNS Setup Guide",
        "Live CNAME, A & TXT DNS verification + Managed HTTPS/SSL",
        "Remove all TechHubAfrica / Workforce Development & Continuity platform branding",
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
