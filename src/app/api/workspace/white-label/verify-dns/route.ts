import dns from "dns/promises";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { planDomainTier, resolvePlanForTenant } from "@/lib/payment-types";
import { sanitizeSnapshotForClient } from "@/lib/suite";
import {
  buildDnsRecordsForDomain,
  defaultWhiteLabelConfig,
  PLATFORM_BASE_DOMAIN,
  PLATFORM_CNAME_TARGET,
  PLATFORM_ORIGIN_IP,
} from "@/lib/white-label";
import type { DnsRecordItem } from "@/lib/types";

export const dynamic = "force-dynamic";

function fullHostForRecord(domain: string, recordHost: string): string {
  const cleanHost = recordHost.trim().replace(/\.+$/, "");
  if (cleanHost === "@" || !cleanHost) return domain;
  if (cleanHost.endsWith(domain)) return cleanHost;
  const parts = domain.split(".");
  const twoPartTlds = new Set(["com.gh", "org.gh", "edu.gh", "gov.gh", "co.uk", "org.uk", "com.ng", "co.ke", "co.za", "com.au"]);
  const lastTwo = parts.length >= 2 ? `${parts[parts.length - 2]}.${parts[parts.length - 1]}` : domain;
  const rootParts = parts.length >= 3 && twoPartTlds.has(lastTwo) ? parts.slice(-3) : parts.slice(-2);
  const rootDomain = rootParts.join(".");
  return `${cleanHost}.${rootDomain}`;
}

async function resolvePlatformIps(): Promise<Set<string>> {
  const set = new Set<string>([PLATFORM_ORIGIN_IP]);
  try {
    const ips = await dns.resolve4(PLATFORM_CNAME_TARGET);
    for (const ip of ips) set.add(ip.trim());
  } catch {
    // keep origin IP
  }
  return set;
}

async function checkSingleRecord(
  domain: string,
  rec: DnsRecordItem,
  platformIps: Set<string>,
): Promise<DnsRecordItem> {
  const targetFqdn = fullHostForRecord(domain, rec.host);
  try {
    if (rec.type === "CNAME") {
      try {
        const cnames = await dns.resolveCname(targetFqdn);
        const normalized = cnames.map((c) => c.toLowerCase().replace(/\.+$/, ""));
        const expected = rec.value.toLowerCase().replace(/\.+$/, "");
        const matched = normalized.some((c) => c === expected || c === PLATFORM_CNAME_TARGET);
        return {
          ...rec,
          verified: matched,
          observedValue: normalized[0] || "No CNAME found",
        };
      } catch {
        // Cloudflare proxy / CNAME flattening resolves directly to A records — check A fallback
        const ips = await dns.resolve4(targetFqdn);
        const matched = ips.some((ip) => platformIps.has(ip.trim()));
        return {
          ...rec,
          verified: matched,
          observedValue: ips.length ? `Proxied/Flattened A: ${ips.join(", ")}` : "Not propagated yet",
        };
      }
    }
    if (rec.type === "A") {
      const ips = await dns.resolve4(targetFqdn);
      const matched = ips.some((ip) => ip.trim() === rec.value.trim() || platformIps.has(ip.trim()));
      return {
        ...rec,
        verified: matched,
        observedValue: ips.join(", ") || "No A record found",
      };
    }
    if (rec.type === "TXT") {
      const txtRows = await dns.resolveTxt(targetFqdn);
      const flat = txtRows.map((chunks) => chunks.join(""));
      const matched = flat.some((entry) => entry.trim() === rec.value.trim());
      return {
        ...rec,
        verified: matched,
        observedValue: flat[0] || "No TXT record found",
      };
    }
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String((err as { code?: string }).code) : "LOOKUP_FAILED";
    return {
      ...rec,
      verified: false,
      observedValue: code === "ENOTFOUND" || code === "ENODATA" ? "Not propagated yet" : `DNS lookup: ${code}`,
    };
  }
  return { ...rec, verified: false, observedValue: "Unchecked" };
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 });
    }
    const stored = await readStore();
    const account = stored.users.find((u) => u.id === session.id);
    if (!account || account.blocked || account.role !== "institution_admin") {
      return NextResponse.json(
        { ok: false, error: "Only the company administrator can verify white-label DNS records." },
        { status: 403 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as { mode?: string } | null;
    const mode = body?.mode === "subdomain" ? "subdomain" : "custom_domain";

    const paymentCfg = await readPaymentConfig();
    const activePlan = resolvePlanForTenant(paymentCfg.plans, stored.tenant.plan);
    const tier = planDomainTier(activePlan);
    const wl = stored.tenant.settings?.whiteLabel ?? defaultWhiteLabelConfig();
    const platformIps = await resolvePlatformIps();

    // 1. Live Subdomain DNS Check (<slug>.techhubafrica.org)
    if (mode === "subdomain") {
      if (tier === "shared") {
        return NextResponse.json(
          { ok: false, error: "Branded subdomains require the Premium or Comprehensive plan." },
          { status: 403 },
        );
      }
      const slug = (wl.subdomainSlug ?? "").trim();
      if (!slug) {
        return NextResponse.json(
          { ok: false, error: "Save a company subdomain first before checking its live status." },
          { status: 400 },
        );
      }
      const host = `${slug}.${PLATFORM_BASE_DOMAIN}`;
      let observedIps: string[] = [];
      let live = false;
      let lookupCode = "";
      try {
        observedIps = await dns.resolve4(host);
        live = observedIps.some((ip) => platformIps.has(ip.trim()));
      } catch (err) {
        lookupCode = err && typeof err === "object" && "code" in err ? String((err as { code?: string }).code) : "ENOTFOUND";
      }

      const message = live
        ? `https://${host} resolves in DNS (${observedIps.join(", ")}) and points to TechHubAfrica.`
        : `https://${host} is saved in your workspace, but DNS does not resolve it yet (${lookupCode || "NXDOMAIN"}). A one-time wildcard DNS record (*.${PLATFORM_BASE_DOMAIN} → ${PLATFORM_ORIGIN_IP}) and cPanel wildcard subdomain proxy must be enabled on TechHubAfrica's server. In the meantime, your instant white-label portal link /portal/${slug} works immediately.`;

      return NextResponse.json(
        {
          ok: true,
          mode: "subdomain",
          host,
          live,
          observedIps,
          originIp: PLATFORM_ORIGIN_IP,
          portalPath: `/portal/${slug}`,
          message,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    // 2. Live Custom Domain DNS Check (e.g. samsuccession.com / succession.ghipps.com)
    if (tier !== "custom_domain") {
      return NextResponse.json(
        { ok: false, error: "White labelling and custom domain DNS verification require the Comprehensive plan." },
        { status: 403 },
      );
    }

    const domain = (wl.customDomain ?? "").trim();
    if (!domain) {
      return NextResponse.json(
        { ok: false, error: "Save a custom domain first before verifying DNS records." },
        { status: 400 },
      );
    }

    const token = wl.verificationToken || "pending";
    // Refresh any stale legacy placeholder IP (185.199.108.153) to the real server IP
    const existingRecords = wl.dnsRecords?.length ? wl.dnsRecords : buildDnsRecordsForDomain(domain, token);
    const records = existingRecords.map((rec) =>
      rec.type === "A" && rec.value === "185.199.108.153" ? { ...rec, value: PLATFORM_ORIGIN_IP } : rec,
    );
    const checked = await Promise.all(records.map((rec) => checkSingleRecord(domain, rec, platformIps)));
    const allVerified = checked.length > 0 && checked.every((r) => r.verified);
    const verifiedCount = checked.filter((r) => r.verified).length;
    const nowIso = new Date().toISOString();
    const message = allVerified
      ? `All ${checked.length} DNS records verified for ${domain}. TechHubAfrica managed SSL & routing is ready.`
      : `${verifiedCount} of ${checked.length} DNS records verified for ${domain}. Add the remaining records at your DNS provider and re-check in a few minutes.`;

    const snapshot = await updateStore((draft) => {
      if (!draft.tenant.settings) {
        draft.tenant.settings = {
          type: "Organisation",
          industry: draft.tenant.sectorLabel || "General",
          contactEmail: "",
          contactPhone: "",
          locations: [draft.tenant.country || "Headquarters"],
          financialYearStart: "01-01",
          planningPeriod: "FY2026",
          approvalOwner: "executive",
          retentionYears: 7,
          assessmentMethod: "Evidence-based position readiness assessment.",
          policies: [],
        };
      }
      draft.tenant.settings.whiteLabel = {
        ...wl,
        customDomain: domain,
        verificationToken: token,
        dnsRecords: checked,
        dnsStatus: allVerified ? "verified" : "pending_dns",
        sslStatus: allVerified ? "active" : "pending",
        dnsCheckedAt: nowIso,
        dnsLastMessage: message,
      };
      appendAudit(draft, {
        actor: account.displayName,
        action: "WHITE_LABEL_DNS_CHECKED",
        entity: domain,
        after: allVerified ? "verified" : `${verifiedCount}/${checked.length} records verified`,
      });
    });

    return NextResponse.json(
      {
        ok: true,
        mode: "custom_domain",
        verified: allVerified,
        message,
        records: checked,
        snapshot: sanitizeSnapshotForClient(snapshot, {
          ...session,
          role: account.role,
          personId: account.personId,
          displayName: account.displayName,
        }),
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not verify DNS records." },
      { status: 500 },
    );
  }
}
