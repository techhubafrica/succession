import dns from "dns/promises";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { appendAudit, readStore, updateStore } from "@/lib/store";
import { readPaymentConfig } from "@/lib/payment-store";
import { planDomainTier, resolvePlanForTenant } from "@/lib/payment-types";
import { sanitizeSnapshotForClient } from "@/lib/suite";
import { buildDnsRecordsForDomain, defaultWhiteLabelConfig, PLATFORM_CNAME_TARGET } from "@/lib/white-label";
import type { DnsRecordItem } from "@/lib/types";

export const dynamic = "force-dynamic";

function fullHostForRecord(domain: string, recordHost: string): string {
  const cleanHost = recordHost.trim().replace(/\.+$/, "");
  if (cleanHost === "@" || !cleanHost) return domain;
  if (cleanHost.endsWith(domain)) return cleanHost;
  // Determine root domain if domain is a subdomain (e.g. succession.ghipps.com -> root ghipps.com)
  const parts = domain.split(".");
  const twoPartTlds = new Set(["com.gh", "org.gh", "edu.gh", "gov.gh", "co.uk", "org.uk", "com.ng", "co.ke", "co.za", "com.au"]);
  const lastTwo = parts.length >= 2 ? `${parts[parts.length - 2]}.${parts[parts.length - 1]}` : domain;
  const rootParts = parts.length >= 3 && twoPartTlds.has(lastTwo) ? parts.slice(-3) : parts.slice(-2);
  const rootDomain = rootParts.join(".");
  return `${cleanHost}.${rootDomain}`;
}

async function checkSingleRecord(domain: string, rec: DnsRecordItem): Promise<DnsRecordItem> {
  const targetFqdn = fullHostForRecord(domain, rec.host);
  try {
    if (rec.type === "CNAME") {
      const cnames = await dns.resolveCname(targetFqdn);
      const normalized = cnames.map((c) => c.toLowerCase().replace(/\.+$/, ""));
      const expected = rec.value.toLowerCase().replace(/\.+$/, "");
      const matched = normalized.some((c) => c === expected || c === PLATFORM_CNAME_TARGET);
      return {
        ...rec,
        verified: matched,
        observedValue: normalized[0] || "No CNAME found",
      };
    }
    if (rec.type === "A") {
      const ips = await dns.resolve4(targetFqdn);
      const matched = ips.includes(rec.value.trim());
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

export async function POST() {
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

    const paymentCfg = await readPaymentConfig();
    const activePlan = resolvePlanForTenant(paymentCfg.plans, stored.tenant.plan);
    if (planDomainTier(activePlan) !== "custom_domain") {
      return NextResponse.json(
        { ok: false, error: "White labelling and custom domain DNS verification require the Comprehensive plan." },
        { status: 403 },
      );
    }

    const wl = stored.tenant.settings?.whiteLabel ?? defaultWhiteLabelConfig();
    const domain = (wl.customDomain ?? "").trim();
    if (!domain) {
      return NextResponse.json(
        { ok: false, error: "Save a custom domain first before verifying DNS records." },
        { status: 400 },
      );
    }

    const token = wl.verificationToken || "pending";
    const records = wl.dnsRecords?.length ? wl.dnsRecords : buildDnsRecordsForDomain(domain, token);
    const checked = await Promise.all(records.map((rec) => checkSingleRecord(domain, rec)));
    const allVerified = checked.length > 0 && checked.every((r) => r.verified);
    const verifiedCount = checked.filter((r) => r.verified).length;
    const nowIso = new Date().toISOString();
    const message = allVerified
      ? `All ${checked.length} DNS records verified for ${domain}. TechHubAfrica managed SSL & routing is active.`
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
