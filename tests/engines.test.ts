import assert from "node:assert/strict";
import test from "node:test";
import { buildSteps, businessDays, matchWorkflow, validateLeave } from "../src/lib/leave-engine";
import { buildYearlyOrgSummary, collectExitRecords, extractYear, getAvailableYears } from "../src/lib/year-history";
import { gradeFromScore, rag, weightedScore } from "../src/lib/performance-engine";
import { getPack } from "../src/lib/packs";
import { createCleanSnapshot, createSeed } from "../src/lib/seed";
import { answerAssistantQuery, computeDashboardInsights, generateAutopilotDrafts, getContextualPrompts } from "../src/lib/ai-engine";
import { branchLines, establishment, measureMix } from "../src/lib/briefing";
import { visiblePulses } from "../src/lib/cascade";
import { messageRecipients, peopleInScope, resolvePlacement } from "../src/lib/scope";
import {
  assessSuccessor,
  buildDefaultRequirementsForPosition,
  commandChain,
  evaluateSuccessionCandidates,
  filterCandidatesByCriteria,
  isSinglePoint,
  matchCompetenciesForRole,
  matchSuccessor,
  readinessHorizon,
  runRandomSuccessionSelector,
  successionHealth,
} from "../src/lib/succession-engine";
import {
  buildDnsRecordsForDomain,
  validateCustomDomain,
  validateSubdomainSlug,
} from "../src/lib/white-label";
import {
  FEMALE_PORTRAITS,
  MALE_PORTRAITS,
  defaultPortraitFor,
  inferSexFromName,
} from "../src/lib/gender-avatar";
import {
  buildComposedEmailHtml,
  buildDeliverableMailPayload,
  buildInviteEmail,
  buildPasswordResetEmail,
  buildTestEmail,
  resolveEhloHostname,
  shouldLetProviderGenerateMessageId,
} from "../src/lib/mailer";
import {
  ALL_PLATFORM_PERMISSIONS,
  canApprovePlan,
  formatAccountExpiry,
  hasPlatformPermission,
  isAccountExpired,
  normalizeExpiryInput,
  platformPermissionsFor,
  redactForPlatform,
  resolvePlatformConfig,
  successionConflicts,
  visibleAnnouncementsForUser,
} from "../src/lib/suite";
import { translate } from "../src/lib/i18n";
import { translatePhrase } from "../src/lib/i18n-phrases";
import { buildPortalProfile, findPortalProfile, orgPortalCodeFor, portalCodeFor, validatePortalLoginBinding, withPortalCodes } from "../src/lib/portal";
import { buildCsvString, buildXlsxBytes } from "../src/lib/export";
import { decodeSession, encodeSession } from "../src/lib/session";
import { DEMO_PASSWORD, PLATFORM_ADMIN_EMAIL, hashPassword, verifyPassword } from "../src/lib/password";
import { canAssignRole } from "../src/lib/permissions";
import { validateImageDataUrl } from "../src/lib/media";
import { publicOriginFromRequest } from "../src/lib/seo";
import { autoLinkPersonalAccountsOnImport, superiorUserIdsForUnit, syncOrgRelationships } from "../src/lib/org-sync";
import { buildOtpAuthUri, generateBackupCodes, generateTotpCode, generateTotpSecret, verifyTotpCode } from "../src/lib/totp";
import { generateQrMatrix, gfMul, qrToSvgDataUrl } from "../src/lib/qr";
import { attachSuite } from "../src/lib/suite-seed";
import {
  detectSmtpProvider,
  emailDomainOf,
  evaluateMailReadiness,
  inferImapHost,
  isGmailAddress,
  isPublicMailboxDomain,
  normalizeGmailAppPassword,
  normalizeMailHost,
  resolveConfiguredFromEmail,
  toPublicMailConfig,
  type StoredMailConfig,
} from "../src/lib/mail-types";
import { defaultMailConfig, institutionMailScopeKey, sealMailSecret, unsealMailSecret } from "../src/lib/mail-store";
import { decodeRfc2047, parseImapFetchBuffer, parseRawRfc822Email } from "../src/lib/imap-client";
import {
  DEFAULT_PUBLIC_CONTACT,
  DEFAULT_SOCIAL_LINKS,
  detectSocialPlatform,
  normalizeSocialUrl,
  sanitizeSocialLinks,
} from "../src/lib/social";
import { hashResetToken } from "../src/lib/password-reset-store";
import { defaultPaymentConfig } from "../src/lib/payment-store";
import { isPrivateOrReservedIp, validateExternalHostSyntax } from "../src/lib/net-guard";
import { checkRateLimit } from "../src/lib/rate-limit";
import { MAIL_SETUP_GUIDES, PAYMENT_GATEWAY_GUIDES, PLATFORM_POLICY_GUIDES } from "../src/lib/config-guides";
import {
  DEFAULT_FX_SETTINGS,
  DEFAULT_SUBSCRIPTION_PLANS,
  convertCurrencyAmount,
  convertPlanCardCurrency,
  planAllowsEntitlement,
  planDomainTier,
  requiredEntitlementForPath,
  resolvePlanForTenant,
  sanitizeFxSettings,
  sanitizeSubscriptionPlans,
  toPublicBillingSummary,
  toPublicPaymentConfig,
} from "../src/lib/payment-types";
import {
  verifyFlutterwaveWebhookHash,
  verifyPaystackWebhookSignature,
  verifyRushPayWebhookSignature,
  verifyStripeWebhookSignature,
} from "../src/lib/payment-gateways";
import { answerPublicVisitor, buildWelcomeMessage } from "../src/lib/public-assistant";
import {
  buildDraftsFromTable,
  compareEmployeeAgainstDirectory,
  parseDelimited,
  parseEmployeeFileRaw,
  rowsToPeople,
  sheetXmlToRows,
} from "../src/lib/sheets";
import { sanitizeSnapshotForClient } from "../src/lib/suite";
import { createHmac } from "node:crypto";

test("weekends and holidays drop out of annual leave", () => {
  const days = businessDays("2026-12-24", "2026-12-28", ["2026-12-25", "2026-12-26"], true);
  assert.equal(days, 2);
});

test("sick leave under three days stops at the supervisor", () => {
  const rule = matchWorkflow(getPack("banking"), "sick", 2);
  assert.deepEqual(rule.steps, ["supervisor"]);
});

test("maternity over 30 days climbs to regional HR", () => {
  const rule = matchWorkflow(getPack("banking"), "maternity", 40);
  assert.equal(rule.steps.at(-2), "regional_hr");
});

test("probation blocks annual leave and a short balance blocks the request", () => {
  const snapshot = createSeed();
  const kofi = snapshot.people.find((p) => p.staffId === "MB-1410")!;
  const annual = snapshot.leaveTypes.find((t) => t.key === "annual")!;
  const blocked = validateLeave({ snapshot, person: kofi, type: annual, start: "2026-12-16", end: "2026-12-16", halfDay: false, asOf: "2026-12-07" });
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /probation/i);
});

test("lower-is-better wait time is red and a strong score is outstanding", () => {
  const kpi = { id: "k", goalId: "g", personId: "p", name: "Wait", category: "customer", weight: 100, target: 8, actual: 11, unit: "Minutes", direction: "LOWER_IS_BETTER" as const, period: "Q4" };
  assert.equal(rag(kpi), "red");
  assert.equal(gradeFromScore(weightedScore([{ ...kpi, actual: 8 }])), "Outstanding");
});

test("kumasi is a single point and ready-now coverage is not complete", () => {
  const snapshot = createSeed();
  const health = successionHealth(snapshot.roles);
  const kumasi = snapshot.roles.find((role) => role.id === "cr-kumasi")!;
  assert.equal(isSinglePoint(kumasi), true);
  assert.equal(health.failures.some((role) => role.id === "cr-kumasi"), true);
  assert.ok(health.coverage < 100);
  assert.equal(snapshot.version, 2);
  assert.ok(snapshot.transfers.length > 0);
  const pulses = visiblePulses(snapshot, { id: "u", username: "admin", displayName: "Selorm", role: "institution_admin" });
  const names = pulses.map((pulse) => pulse.name);
  assert.ok(names.indexOf("Kumasi Branch") < names.indexOf("Greater Accra"));
  assert.deepEqual(commandChain(snapshot, "u-kumasi").map((step) => step.name), ["Meridian Bank", "Ghana", "Ashanti", "Kumasi Branch"]);
  const horizon = readinessHorizon(snapshot.roles);
  assert.equal(horizon.ready_now, 2);
  assert.equal(horizon.open, 1);
  assert.equal(horizon.ready_1_2, 1);
});

test("readiness follows competency gaps, not the fit percentage", () => {
  const snapshot = createSeed();
  const role = snapshot.roles.find((item) => item.id === "cr-finance")!;
  const nana = snapshot.people.find((person) => person.id === "p-nana")!;
  const ama = snapshot.people.find((person) => person.id === "p-ama")!;
  const abena = snapshot.people.find((person) => person.id === "p-abena")!;
  const ready = assessSuccessor(role, nana, snapshot.competencyRatings);
  const soon = assessSuccessor(role, ama, snapshot.competencyRatings);
  const later = assessSuccessor(role, abena, snapshot.competencyRatings);
  assert.equal(ready.readiness, "ready_now");
  assert.equal(ready.fit, 92);
  assert.equal(soon.readiness, "ready_1_2");
  assert.ok(soon.gaps.some((gap) => gap.label === "Financial management"));
  assert.equal(later.readiness, "ready_3_5");
  assert.ok(later.fit < soon.fit);
  assert.ok(later.gaps.some((gap) => gap.label === "Strategic planning" || gap.label === "Professional qualifications"));
  const draftOnly = snapshot.competencyRatings.map((rating) => ({ ...rating, status: "draft" as const }));
  assert.equal(assessSuccessor(role, nana, draftOnly).readiness, "not_assessed");
});

test("branch establishment counts each branch once", () => {
  const snapshot = createSeed();
  const session = { id: "u", username: "admin", displayName: "Selorm", role: "institution_admin" as const };
  const lines = branchLines(snapshot, session);
  const posts = establishment(lines);
  assert.equal(posts.target, 72);
  assert.equal(posts.people, 9);
  assert.equal(lines.find((line) => line.name === "Airport City Branch")?.people, 7);
  const mix = measureMix(snapshot, peopleInScope(snapshot, session));
  assert.equal(mix.total, 11);
  assert.equal(mix.green, 6);
  assert.equal(mix.red, 4);
  const supervisor = branchLines(snapshot, { id: "s", username: "supervisor", displayName: "Efua", role: "supervisor", personId: "p-efua" });
  assert.equal(supervisor.length, 1);
  assert.equal(supervisor[0]?.name, "Retail Banking");
  assert.equal(supervisor[0]?.people, 5);
  assert.equal(supervisor[0]?.target, 10);
});

test("supervisors and regional directors see their people, and a vacant chair is not required", () => {
  const snapshot = createSeed();
  const supervisor = peopleInScope(snapshot, { id: "s", username: "supervisor", displayName: "Efua", role: "supervisor", personId: "p-efua" });
  assert.ok(supervisor.some((person) => person.id === "p-abena"));
  assert.ok(supervisor.some((person) => person.id === "p-nana"));
  assert.ok(supervisor.some((person) => person.id === "p-kofi"));
  const regional = peopleInScope(snapshot, { id: "rd", username: "regional", displayName: "Kwame", role: "regional_director", personId: "p-kwame" });
  assert.ok(regional.some((person) => person.id === "p-abena"));
  assert.equal(regional.some((person) => person.unitId === "u-kumasi"), false);
  const employee = peopleInScope(snapshot, { id: "e", username: "employee", displayName: "Abena", role: "employee", personId: "p-abena" });
  assert.deepEqual(employee.map((person) => person.id), ["p-abena"]);
  const abena = snapshot.people.find((person) => person.id === "p-abena")!;
  const skipped = buildSteps(getPack("banking"), { ...abena, supervisorId: undefined, reviewerId: undefined, unitId: "missing" }, [], "sick", 2, []);
  assert.equal(skipped.length, 0);
  const routed = buildSteps(getPack("banking"), { ...abena, supervisorId: undefined, reviewerId: undefined }, snapshot.people, "sick", 2, snapshot.units);
  assert.equal(routed[0]?.assigneeId, "p-efua");
});

test("each language translates the workspace, not only a few labels", () => {
  const keys = ["app.home", "app.leave", "app.people", "ui.leaveTitle", "ui.peopleLead", "ui.messagesTitle", "ui.settingsTitle", "ui.duty.employee", "nav.login", "auth.loginTitle"];
  for (const locale of ["fr", "es", "pt", "de", "ar", "sw", "ha", "yo", "zh"] as const) {
    for (const key of keys) {
      assert.notEqual(translate(locale, key), translate("en", key), `${locale} ${key}`);
    }
  }
});

test("a person can sit on more than one slate, and the platform cannot see them", () => {
  const snapshot = createSeed();
  const clashes = successionConflicts(snapshot);
  const nana = clashes.find((row) => row.personId === "p-nana");
  assert.ok(nana);
  assert.ok(nana.posts.length >= 2);
  assert.equal(snapshot.cycles[0]?.status, "in_review");
  assert.equal(snapshot.tenant.settings?.approvalOwner, "executive");
  const executive = { id: "user-p-selorm", username: "admin", displayName: "Selorm", role: "institution_admin" as const };
  const committee = { id: "user-executive", username: "executive", displayName: "Board", role: "institution_admin" as const };
  assert.equal(canApprovePlan(snapshot, executive), true);
  assert.equal(canApprovePlan(snapshot, committee), false);
  snapshot.tenant.settings!.approvalOwner = "committee";
  assert.equal(canApprovePlan(snapshot, committee), true);
  assert.equal(canApprovePlan(snapshot, executive), false);
  const hidden = redactForPlatform(snapshot);
  assert.equal(hidden.people.length, 0);
  assert.equal(hidden.roles.length, 0);
  assert.ok(hidden.platformOrgs.length >= 2);
  assert.equal(peopleInScope(snapshot, { id: "user-platform", username: PLATFORM_ADMIN_EMAIL, displayName: "Aegis", role: "super_admin" }).length, 0);
  assert.equal(snapshot.readinessLog.some((row) => row.band === "not_ready"), true);
});

test("demo password verifies", () => {
  const snapshot = createSeed();
  assert.equal(verifyPassword(DEMO_PASSWORD, snapshot.users[1].passwordHash), true);
  assert.equal(verifyPassword("nope", snapshot.users[1].passwordHash), false);
});

test("organization and employee relationships stay aligned after mutations", () => {
  const snapshot = createSeed();
  // Simulate separating a supervisor/unit head and deleting a unit
  const efua = snapshot.people.find((p) => p.id === "p-efua")!;
  efua.status = "separated";
  const synced = syncOrgRelationships(snapshot);
  const retail = synced.units.find((u) => u.id === "u-retail")!;
  assert.equal(retail.headId, undefined);
  const nana = synced.people.find((p) => p.id === "p-nana")!;
  assert.notEqual(nana.supervisorId, "p-efua");
  const efuaUser = synced.users.find((u) => u.personId === "p-efua")!;
  assert.equal(efuaUser.blocked, true);
  const meridian = synced.platformOrgs.find((o) => o.id === "org-meridian")!;
  assert.equal(meridian.usedSeats, synced.people.filter((p) => p.status !== "separated").length);
  assert.equal(meridian.members?.some((m) => m.id === "p-efua"), false);
});

test("navigation modules, platform tabs, and common phrases translate across all locales", () => {
  const navKeys = ["mod.structure", "mod.positions", "mod.competency", "mod.development", "plat.plans", "plat.home", "nav.suite", "nav.tools"];
  for (const locale of ["fr", "es", "pt", "de", "ar", "sw", "ha", "yo", "zh"] as const) {
    for (const key of navKeys) {
      assert.notEqual(translate(locale, key), translate("en", key), `${locale} ${key}`);
    }
    assert.notEqual(translatePhrase(locale, "Export"), "Export", `${locale} Export`);
    assert.notEqual(translatePhrase(locale, "Publish brand"), "Publish brand", `${locale} Publish brand`);
  }
});

test("every user gets a unique portal code with org and person name, and institution URL resolves", () => {
  const snapshot = createSeed();
  const codes = new Set<string>();
  for (const user of snapshot.users) {
    const code = user.portalCode || portalCodeFor(user.username);
    assert.ok(code.length >= 6);
    assert.equal(codes.has(code), false, `duplicate portal code for ${user.username}`);
    codes.add(code);
  }
  const selorm = snapshot.users.find((u) => u.username === "admin")!;
  assert.ok(selorm.portalCode?.includes("meridian-bank"), `expected org slug in ${selorm.portalCode}`);
  assert.ok(selorm.portalCode?.includes("selorm-adepa"), `expected person name in ${selorm.portalCode}`);

  const orgSlug = orgPortalCodeFor("Meridian Bank");
  assert.equal(orgSlug, "meridian-bank");
  const orgPortal = findPortalProfile(snapshot, orgSlug);
  assert.ok(orgPortal);
  assert.equal(orgPortal?.isOrgPortal, true);
  assert.equal(orgPortal?.orgName, "Meridian Bank");

  const resolvedUser = findPortalProfile(snapshot, selorm.portalCode!);
  assert.equal(resolvedUser?.displayName, "Selorm Adepa");

  const auditor = snapshot.users.find((u) => u.role === "auditor")!;
  const profile = buildPortalProfile(snapshot, auditor);
  assert.equal(profile.orgName, "Meridian Bank");
  assert.equal(profile.roleLabel, "Auditor");
  assert.equal(profile.displayName, auditor.displayName);
});

test("new organization sync preserves its own name and does not leak sample imagery", () => {
  const snapshot = createSeed();
  snapshot.tenant.id = "ten-acme";
  snapshot.tenant.name = "Acme University";
  snapshot.tenant.brand = { brandName: "Acme University", primary: "#123456", accent: "#654321" };
  snapshot.platformOrgs = snapshot.platformOrgs.filter((o) => o.id !== "ten-acme");
  const synced = syncOrgRelationships(snapshot);
  const acme = synced.platformOrgs.find((o) => o.id === "ten-acme")!;
  assert.ok(acme);
  assert.equal(acme.name, "Acme University");
  assert.equal(acme.logoUrl, undefined);
  assert.equal(acme.coverUrl, undefined);
});

test("CSV and Excel (.xlsx) export builders produce valid output", () => {
  const csv = buildCsvString({
    filename: "staff",
    headers: ["Name", "Role"],
    rows: [["Ada, Okafor", 'Senior "Lead"']],
  });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"Ada, Okafor","Senior ""Lead"""/);

  const xlsx = buildXlsxBytes("Staff", ["Name", "Score"], [["Ada", 95]]);
  // Valid ZIP local file header magic bytes "PK\x03\x04"
  assert.equal(xlsx[0], 0x50);
  assert.equal(xlsx[1], 0x4b);
  assert.equal(xlsx[2], 0x03);
  assert.equal(xlsx[3], 0x04);
  const decoded = new TextDecoder().decode(xlsx);
  assert.ok(decoded.includes("xl/worksheets/sheet1.xml"));
  assert.ok(decoded.includes("Ada"));
  assert.ok(decoded.includes("<v>95</v>"));
});

test("session token preserves personal portal loginOrigin for sign-out redirect", () => {
  const token = encodeSession({
    id: "user-auditor",
    username: "auditor",
    displayName: "Kofi Mensah",
    role: "auditor",
    loginOrigin: "/portal/auditor-a1b2c3",
  });
  const decoded = decodeSession(token);
  assert.ok(decoded);
  assert.equal(decoded?.loginOrigin, "/portal/auditor-a1b2c3");
});

test("authenticator verification is opt-in by default and TOTP codes verify cleanly", () => {
  const snapshot = createSeed();
  const platform = snapshot.users.find((u) => u.id === "user-platform")!;
  const employee = snapshot.users.find((u) => u.username === "employee")!;
  assert.equal(platform.username, PLATFORM_ADMIN_EMAIL);
  assert.equal(platform.email, PLATFORM_ADMIN_EMAIL);
  assert.equal(verifyPassword(PLATFORM_ADMIN_EMAIL, platform.passwordHash), true);
  assert.equal(Boolean(platform.mfaEnabled), false);
  assert.equal(Boolean(employee.mfaEnabled), false);

  const secret = generateTotpSecret();
  assert.ok(secret.length >= 32);
  const now = 1_765_700_000_000;
  const code = generateTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, { timeMs: now }), true);
  assert.equal(verifyTotpCode(secret, code, { timeMs: now + 30_000 }), true);
  assert.equal(verifyTotpCode(secret, code, { timeMs: now + 120_000 }), false);
  assert.equal(verifyTotpCode(secret, "000000", { timeMs: now }), code === "000000");

  const uri = buildOtpAuthUri({ secret, accountName: PLATFORM_ADMIN_EMAIL, issuer: "Aegis Platform" });
  assert.ok(uri.startsWith("otpauth://totp/"));
  assert.ok(uri.includes(`secret=${secret}`));

  const backupCodes = generateBackupCodes(6);
  assert.equal(backupCodes.length, 6);
  for (const item of backupCodes) assert.match(item, /^\d{6}$/);

  // Legacy pre-seeded mfaEnabled=true without a configured secret must normalize back to false
  platform.mfaEnabled = true;
  platform.mfaSecret = undefined;
  const changed = attachSuite(snapshot);
  assert.equal(changed, true);
  assert.equal(platform.mfaEnabled, false);
});

test("QR code generator produces ISO/IEC 18004 scannable matrices with valid RS ECC and payload", () => {
  const secret = generateTotpSecret();
  const uri = buildOtpAuthUri({ secret, accountName: PLATFORM_ADMIN_EMAIL, issuer: "Aegis Platform" });
  const qr = generateQrMatrix(uri);
  const { version, size, mask, modules } = qr;
  assert.equal(size, version * 4 + 17);

  // Verify dark module and timing patterns
  assert.equal(modules[size - 8][8], 1);
  for (let i = 8; i < size - 8; i++) {
    assert.equal(modules[6][i], i % 2 === 0 ? 1 : 0);
    assert.equal(modules[i][6], i % 2 === 0 ? 1 : 0);
  }

  // Verify both format information copies match and decode back to ECC-M (00) + mask
  const topLeftCoords: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let fmt1 = 0;
  for (const [r, c] of topLeftCoords) fmt1 = (fmt1 << 1) | modules[r][c];
  let fmt2 = 0;
  for (let i = 0; i < 7; i++) fmt2 = (fmt2 << 1) | modules[size - 1 - i][8];
  for (let i = 0; i < 8; i++) fmt2 = (fmt2 << 1) | modules[8][size - 8 + i];
  assert.equal(fmt1, fmt2);
  const unmaskedFmt = fmt1 ^ 0x5412;
  assert.equal((unmaskedFmt >>> 13) & 0b11, 0b00); // ECC Level M
  assert.equal((unmaskedFmt >>> 10) & 0b111, mask);

  // Build function-module mask and read back data+ECC bits in zigzag order
  const alignmentsByVersion: Record<number, number[]> = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  };
  const isFn = Array.from({ length: size }, () => new Uint8Array(size));
  const markRect = (r0: number, c0: number, r1: number, c1: number) => {
    for (let r = Math.max(0, r0); r <= Math.min(size - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(size - 1, c1); c++) isFn[r][c] = 1;
    }
  };
  markRect(0, 0, 8, 8);
  markRect(0, size - 8, 8, size - 1);
  markRect(size - 8, 0, size - 1, 8);
  for (let i = 0; i < size; i++) { isFn[6][i] = 1; isFn[i][6] = 1; }
  const alignList = alignmentsByVersion[version] ?? [];
  const firstAlign = alignList[0];
  const lastAlign = alignList[alignList.length - 1];
  for (const r of alignList) {
    for (const c of alignList) {
      if (
        (r === firstAlign && c === firstAlign) ||
        (r === firstAlign && c === lastAlign) ||
        (r === lastAlign && c === firstAlign)
      ) {
        continue;
      }
      markRect(r - 2, c - 2, r + 2, c + 2);
    }
  }
  if (version >= 7) {
    markRect(0, size - 11, 5, size - 9);
    markRect(size - 11, 0, size - 9, 5);
  }
  const maskFn = (r: number, c: number) => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  };
  const bits: number[] = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFn[r][c]) continue;
        const raw = modules[r][c] ^ (maskFn(r, c) ? 1 : 0);
        bits.push(raw);
      }
    }
    upward = !upward;
  }

  // Decode codewords for Version 6 or 7 ECC-M (4 equal blocks) and verify RS syndrome == 0
  const totalBytes = Math.floor(bits.length / 8);
  const codewords = new Uint8Array(totalBytes);
  for (let i = 0; i < totalBytes; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    codewords[i] = val;
  }
  const blockSpecByVer: Record<number, { groups: [number, number][]; eccLen: number }> = {
    5: { groups: [[2, 43]], eccLen: 24 },
    6: { groups: [[4, 27]], eccLen: 16 },
    7: { groups: [[4, 31]], eccLen: 18 },
    8: { groups: [[2, 38], [2, 39]], eccLen: 22 },
  };
  const spec = blockSpecByVer[version];
  assert.ok(spec, `unexpected QR version ${version} for TOTP URI`);
  const blockDataLens: number[] = [];
  for (const [count, len] of spec.groups) {
    for (let i = 0; i < count; i++) blockDataLens.push(len);
  }
  const totalDataBytes = blockDataLens.reduce((s, n) => s + n, 0);
  const totalBlocks = blockDataLens.length;
  assert.equal(totalBytes, totalDataBytes + totalBlocks * spec.eccLen);

  // De-interleave (handling uneven block lengths per ISO/IEC 18004) and verify RS syndromes are all 0
  const gfExp = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { gfExp[i] = x; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  const blockData: number[][] = blockDataLens.map(() => []);
  const maxDataLen = Math.max(...blockDataLens);
  let cursor = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (i < blockDataLens[b]) {
        blockData[b].push(codewords[cursor++]);
      }
    }
  }
  const dataOut: number[] = [];
  for (let b = 0; b < totalBlocks; b++) {
    dataOut.push(...blockData[b]);
    const block = [...blockData[b]];
    for (let i = 0; i < spec.eccLen; i++) block.push(codewords[totalDataBytes + i * totalBlocks + b]);
    for (let root = 0; root < spec.eccLen; root++) {
      const alpha = gfExp[root];
      let syndrome = 0;
      for (const coeff of block) syndrome = gfMul(syndrome, alpha) ^ coeff;
      assert.equal(syndrome, 0, `RS syndrome failed for block ${b} root ${root}`);
    }
  }

  // Decode Byte-mode payload and verify exact URI round-trip
  const dataBits: number[] = [];
  for (const byte of dataOut) {
    for (let i = 7; i >= 0; i--) dataBits.push((byte >>> i) & 1);
  }
  const readBits = (pos: number, len: number) => {
    let v = 0;
    for (let i = 0; i < len; i++) v = (v << 1) | dataBits[pos + i];
    return v;
  };
  assert.equal(readBits(0, 4), 0b0100); // Byte mode
  const payloadLen = readBits(4, 8);
  const payloadBytes = new Uint8Array(payloadLen);
  for (let i = 0; i < payloadLen; i++) payloadBytes[i] = readBits(12 + i * 8, 8);
  assert.equal(new TextDecoder().decode(payloadBytes), uri);

  const svgDataUrl = qrToSvgDataUrl(uri);
  assert.ok(svgDataUrl.startsWith("data:image/svg+xml;base64,"));
  const svg = Buffer.from(svgDataUrl.split(",")[1], "base64").toString("utf8");
  assert.ok(svg.includes("<svg ") && svg.includes("<path d=\"M"));
});

test("AutoPilot scan generates deduplicated, explainable drafts and respects platform isolation", () => {
  const snapshot = createSeed();
  snapshot.ai = [];
  // Ensure at least one open leave request has no reliever assigned
  const openReq = snapshot.requests.find((r) => ["submitted", "in_review"].includes(r.status));
  if (openReq) openReq.relieverId = undefined;

  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };
  const firstRun = generateAutopilotDrafts(snapshot, hrUser);
  assert.ok(firstRun.length >= 2, "expected coverage, successor, or compliance drafts");
  assert.ok(firstRun.every((d) => d.status === "pending" && d.confidence > 0 && d.reasoning.length > 0));

  // Deduplication: adding them to snapshot.ai and re-running should produce zero duplicates
  snapshot.ai.unshift(...firstRun);
  const secondRun = generateAutopilotDrafts(snapshot, hrUser);
  assert.equal(secondRun.length, 0);

  // Platform super_admin must never generate tenant-level employee drafts
  const superUser = { id: "user-platform", username: PLATFORM_ADMIN_EMAIL, role: "super_admin" as const, displayName: "Platform Admin" };
  assert.equal(generateAutopilotDrafts(snapshot, superUser).length, 0);
});

test("Aegis AI answers contextually on user and platform dashboards while enforcing tenant isolation", () => {
  const snapshot = createSeed();
  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };

  // Employee lookup by name
  const personReply = answerAssistantQuery(snapshot, hrUser, "Tell me about Efua Sarpong", "/app/people");
  assert.ok(personReply.text.includes("Efua Sarpong"));
  assert.ok(personReply.text.includes("Retail Supervisor"));

  // Executive briefing on dashboard
  const briefing = answerAssistantQuery(snapshot, hrUser, "Executive briefing", "/app");
  assert.ok(briefing.text.includes("Workforce in scope:"));
  assert.ok(briefing.text.includes("Succession:"));

  // Platform admin strict boundary check: redacted snapshot never leaks employee names
  const redacted = redactForPlatform(snapshot);
  const superUser = { id: "user-platform", username: PLATFORM_ADMIN_EMAIL, role: "super_admin" as const, displayName: "Platform Admin" };
  const platReply = answerAssistantQuery(redacted, superUser, "Tell me about Efua Sarpong and executive briefing", "/app/platform/reports");
  assert.ok(!platReply.text.includes("Efua Sarpong"));
  assert.ok(platReply.text.includes("Platform Executive Briefing"));

  // Clean empty workspace gives helpful onboarding guidance
  const clean = createCleanSnapshot();
  const newAdmin = { id: "u-1", username: "founder", role: "institution_admin" as const, displayName: "Founder" };
  const insights = computeDashboardInsights(clean, newAdmin, "/app");
  assert.ok(insights.length >= 1);
  assert.ok(getContextualPrompts(superUser, "/app/platform/audit").includes("Security & failed logins"));
  assert.ok(getContextualPrompts(hrUser, "/app/succession").includes("Single points of failure"));
});

test("platform RBAC grants granular monitor permissions and enforces overrides", () => {
  const superAdmin = { platformRole: "super_admin" as const, blocked: false };
  assert.equal(platformPermissionsFor(superAdmin).length, ALL_PLATFORM_PERMISSIONS.length);
  assert.equal(hasPlatformPermission(superAdmin, "platform.staff.manage"), true);
  assert.equal(hasPlatformPermission(superAdmin, "platform.support.assist"), true);

  const monitor = { platformRole: "platform_auditor" as const, blocked: false };
  assert.equal(hasPlatformPermission(monitor, "platform.dashboard"), true);
  assert.equal(hasPlatformPermission(monitor, "platform.audit"), true);
  assert.equal(hasPlatformPermission(monitor, "platform.config"), false);
  assert.equal(hasPlatformPermission(monitor, "platform.orgs.manage"), false);

  const customMonitor = {
    platformRole: "platform_auditor" as const,
    platformPermissions: ["platform.dashboard" as const, "platform.announcements" as const],
    blocked: false,
  };
  assert.equal(hasPlatformPermission(customMonitor, "platform.announcements"), true);
  assert.equal(hasPlatformPermission(customMonitor, "platform.audit"), false);

  const suspended = { platformRole: "support" as const, blocked: true };
  assert.equal(platformPermissionsFor(suspended).length, 0);
  assert.equal(hasPlatformPermission(suspended, "platform.support.chat"), false);
});

test("system announcements filter by status, audience, expiry, and acknowledgement", () => {
  const snapshot = createSeed();
  snapshot.announcements = [
    {
      id: "ann-1",
      title: "Global Maintenance",
      body: "System upgrade tonight.",
      severity: "warning",
      audience: "all",
      status: "published",
      dismissible: true,
      createdAt: "2026-12-10T10:00:00.000Z",
      publishedAt: "2026-12-10T10:00:00.000Z",
      createdBy: "Aegis Platform",
      acknowledgedBy: [],
    },
    {
      id: "ann-2",
      title: "Admin Policy",
      body: "HR & Admin guidance.",
      severity: "info",
      audience: "admins_only",
      status: "published",
      dismissible: true,
      createdAt: "2026-12-10T10:00:00.000Z",
      publishedAt: "2026-12-10T10:00:00.000Z",
      createdBy: "Aegis Platform",
      acknowledgedBy: [],
    },
    {
      id: "ann-3",
      title: "Unpublished Draft",
      body: "Not live yet.",
      severity: "info",
      audience: "all",
      status: "draft",
      dismissible: true,
      createdAt: "2026-12-10T10:00:00.000Z",
      createdBy: "Aegis Platform",
      acknowledgedBy: [],
    },
    {
      id: "ann-4",
      title: "Expired Notice",
      body: "Old notice.",
      severity: "info",
      audience: "all",
      status: "published",
      dismissible: true,
      expiresAt: "2026-12-01T00:00:00.000Z",
      createdAt: "2026-11-20T10:00:00.000Z",
      publishedAt: "2026-11-20T10:00:00.000Z",
      createdBy: "Aegis Platform",
      acknowledgedBy: [],
    },
  ];

  const emp = { id: "user-p-abena", username: "employee", displayName: "Abena", role: "employee" as const };
  const hr = { id: "user-p-akosua", username: "hr", displayName: "Akosua", role: "hr" as const };
  const now = "2026-12-14T12:00:00.000Z";

  assert.deepEqual(visibleAnnouncementsForUser(snapshot, emp, now).map((a) => a.id), ["ann-1"]);
  assert.deepEqual(visibleAnnouncementsForUser(snapshot, hr, now).map((a) => a.id), ["ann-1", "ann-2"]);

  // Dismissing hides it for that user only
  snapshot.announcements[0].acknowledgedBy.push(emp.id);
  assert.deepEqual(visibleAnnouncementsForUser(snapshot, emp, now).map((a) => a.id), []);
  assert.deepEqual(visibleAnnouncementsForUser(snapshot, hr, now).map((a) => a.id), ["ann-1", "ann-2"]);
});

test("session token preserves consent-gated assisted support impersonation context and defaults resolve cleanly", () => {
  const token = encodeSession({
    id: "user-p-akosua",
    username: "hr.officer",
    displayName: "Akosua Mensah",
    role: "hr",
    personId: "p-akosua",
    impersonation: {
      adminId: "user-platform",
      adminUsername: PLATFORM_ADMIN_EMAIL,
      adminDisplayName: "Aegis Platform",
      adminLoginOrigin: "/admin",
      ticketId: "tk-123",
      accessRequestId: "sar-456",
      startedAt: "2026-12-14T16:00:00.000Z",
      expiresAt: "2026-12-14T16:30:00.000Z",
    },
  });
  const decoded = decodeSession(token);
  assert.ok(decoded);
  assert.equal(decoded?.impersonation?.adminId, "user-platform");
  assert.equal(decoded?.impersonation?.ticketId, "tk-123");
  assert.equal(decoded?.impersonation?.accessRequestId, "sar-456");

  const cfg = resolvePlatformConfig({ sessionMinutes: 120 });
  assert.equal(cfg.sessionMinutes, 120);
  assert.equal(cfg.allowSupportImpersonation, true);
  assert.equal(cfg.features.supportAssistedAccess, true);
  assert.equal(cfg.maxFailedLoginAttempts, 5);
});

test("email & SMTP configuration detects public mailboxes, auto-detects providers, seals secrets, and routes shared vs own SMTP", () => {
  assert.equal(isPublicMailboxDomain(emailDomainOf("hr@gmail.com")), true);
  assert.equal(isPublicMailboxDomain(emailDomainOf("user@outlook.com")), true);
  assert.equal(isPublicMailboxDomain(emailDomainOf("hr@meridianbank.org")), false);

  assert.equal(detectSmtpProvider("smtp.gmail.com"), "google");
  assert.equal(detectSmtpProvider("smtp.office365.com"), "microsoft");
  assert.equal(detectSmtpProvider("smtp-relay.brevo.com"), "brevo");
  assert.equal(detectSmtpProvider("smtp.zoho.com"), "zoho");
  assert.equal(detectSmtpProvider("mail.meridianbank.org"), "webmail");

  // AES-256-GCM sealing round-trip & zero password leakage in PublicMailConfig
  const sealed = sealMailSecret("super-secret-smtp-key");
  assert.ok(sealed.startsWith("enc:v1:"));
  assert.notEqual(sealed, "super-secret-smtp-key");
  assert.equal(unsealMailSecret(sealed), "super-secret-smtp-key");

  const platformRelay: StoredMailConfig = {
    ...defaultMailConfig("platform", "platform", { senderName: "Aegis Platform", contactEmail: "support@aegis.africa" }),
    fromEmail: "mailer@aegis.africa",
    replyToEmail: "support@aegis.africa",
    receiveEmail: "support@aegis.africa",
    smtpHost: "smtp-relay.brevo.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    smtpUsername: "login@smtp-brevo.com",
    smtpPassword: "xsmtpsib-secret-value",
    verifiedAt: "2026-12-15T12:00:00.000Z",
    allowSharedRelay: true,
    enabled: true,
  };

  const pubPlatform = toPublicMailConfig(platformRelay, "platform", platformRelay);
  assert.equal(pubPlatform.ready, true);
  assert.equal(pubPlatform.hasPassword, true);
  assert.equal("smtpPassword" in pubPlatform, false);

  // Institution using shared relay succeeds when platform relay is ready
  const instShared: StoredMailConfig = {
    ...defaultMailConfig("org-meridian", "institution", { senderName: "Meridian Bank", contactEmail: "hr@meridianbank.org" }),
    deliveryMode: "shared",
    replyToEmail: "hr@meridianbank.org",
    receiveEmail: "inbox@meridianbank.org",
  };
  const sharedEval = evaluateMailReadiness(instShared, "institution", platformRelay);
  assert.equal(sharedEval.ready, true);
  assert.equal(sharedEval.effectiveMode, "shared");
  assert.equal(sharedEval.effectiveFrom, "mailer@aegis.africa");
  assert.equal(sharedEval.effectiveReplyTo, "hr@meridianbank.org");

  // Public mailbox Sent-from forces own SMTP mode even if deliveryMode was shared
  const instGmail: StoredMailConfig = {
    ...instShared,
    fromEmail: "meridian.hr@gmail.com",
  };
  const gmailEval = evaluateMailReadiness(instGmail, "institution", platformRelay);
  assert.equal(gmailEval.effectiveMode, "own");
  assert.equal(gmailEval.ready, false);

  // Once institution connects and verifies own SMTP, it is ready and routes directly
  const instOwnReady: StoredMailConfig = {
    ...instGmail,
    deliveryMode: "own",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    smtpUsername: "meridian.hr@gmail.com",
    smtpPassword: "app-password-16ch",
    verifiedAt: "2026-12-15T12:30:00.000Z",
  };
  const ownPub = toPublicMailConfig(instOwnReady, "institution", platformRelay);
  assert.equal(ownPub.ready, true);
  assert.equal(ownPub.ownReady, true);
  assert.equal(ownPub.effectiveMode, "own");
  assert.equal(ownPub.effectiveFrom, "meridian.hr@gmail.com");
  assert.equal(ownPub.hasPassword, true);
  assert.equal(ownPub.resolvedImapHost, "imap.gmail.com");
  assert.equal(ownPub.imapReady, true);
  assert.equal("smtpPassword" in ownPub, false);
  assert.equal("imapPassword" in ownPub, false);
});

test("IMAP host inference and RFC 822 / MIME / IMAP literal parser handle replies cleanly", () => {
  assert.equal(inferImapHost("google", "smtp.gmail.com"), "imap.gmail.com");
  assert.equal(inferImapHost("microsoft", "smtp.office365.com"), "outlook.office365.com");
  assert.equal(inferImapHost("zoho", "smtp.zoho.com"), "imap.zoho.com");
  assert.equal(inferImapHost("webmail", "smtp.meridianbank.org"), "imap.meridianbank.org");
  assert.equal(inferImapHost("webmail", "mail.meridianbank.org"), "mail.meridianbank.org");
  assert.equal(inferImapHost("brevo", "smtp-relay.brevo.com"), "");
  assert.equal(inferImapHost("brevo", "smtp-relay.brevo.com", "mail.meridianbank.org"), "mail.meridianbank.org");

  assert.equal(decodeRfc2047("=?UTF-8?B?UmU6IEhlbGxvIFdvcmxk?="), "Re: Hello World");

  const rawEmail = [
    "From: \"Ama Boateng\" <ama@client.org>",
    "To: hr@meridianbank.org",
    "Subject: =?UTF-8?Q?Re:_Invitation_to_Meridian?=",
    "Date: Tue, 15 Dec 2026 15:30:00 +0000",
    "Message-ID: <reply-99@client.org>",
    "In-Reply-To: <aegis-123@meridianbank.org>",
    "Content-Type: multipart/alternative; boundary=\"b1\"",
    "",
    "--b1",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Thanks! I have accepted the invitation=2E",
    "--b1",
    "Content-Type: text/html; charset=utf-8",
    "",
    "<p>Thanks! I have accepted the invitation.</p>",
    "--b1--",
  ].join("\r\n");

  const imapPayload = Buffer.from(
    `* 42 FETCH (UID 1042 FLAGS () INTERNALDATE "15-Dec-2026 15:30:00 +0000" BODY[] {${Buffer.byteLength(rawEmail, "utf8")}}\r\n${rawEmail})\r\n`,
    "utf8",
  );
  const fetched = parseImapFetchBuffer(imapPayload);
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].uid, "1042");
  assert.equal(fetched[0].seen, false);

  const parsed = parseRawRfc822Email(fetched[0].rawEmail, fetched[0]);
  assert.equal(parsed.fromName, "Ama Boateng");
  assert.equal(parsed.fromEmail, "ama@client.org");
  assert.equal(parsed.subject, "Re: Invitation to Meridian");
  assert.equal(parsed.messageId, "<reply-99@client.org>");
  assert.equal(parsed.inReplyTo, "<aegis-123@meridianbank.org>");
  assert.ok(parsed.bodyText.includes("Thanks! I have accepted the invitation."));

  // Quick Gmail & cPanel setup helpers
  assert.equal(normalizeGmailAppPassword("abcd efgh ijkl mnop"), "abcdefghijklmnop");
  assert.equal(normalizeGmailAppPassword("  xyzw 1234\nabcd 5678  "), "xyzw1234abcd5678");
  assert.equal(isGmailAddress("hope.clinic@gmail.com"), true);
  assert.equal(isGmailAddress("admin@googlemail.com"), true);
  assert.equal(isGmailAddress("info@meridianbank.org"), false);
  assert.equal(normalizeMailHost("  mail.techhubafrica.org  "), "mail.techhubafrica.org");
  assert.equal(normalizeMailHost("https://server.kingadutechsolutions.com:993/"), "server.kingadutechsolutions.com");
  assert.equal(normalizeMailHost("imap://MAIL.Example.org:465"), "mail.example.org");
});

test("social media platform auto-detection and public contact defaults work cleanly", () => {
  assert.equal(detectSocialPlatform("https://www.whatsapp.com/channel/0029Vb5t0vZGpLHSbGtLzU2S").id, "whatsapp");
  assert.equal(detectSocialPlatform("https://www.facebook.com/people/Tech-Hub-Africa/61558147625486/").id, "facebook");
  assert.equal(detectSocialPlatform("https://www.linkedin.com/company/tech-hub-africa-llc/").id, "linkedin");
  assert.equal(detectSocialPlatform("https://www.youtube.com/@TechHubAfricallc").id, "youtube");
  assert.equal(detectSocialPlatform("instagram.com/techhubafrica").id, "instagram");
  assert.equal(detectSocialPlatform("https://x.com/techhubafrica").id, "x");
  assert.equal(detectSocialPlatform("https://www.tiktok.com/@techhubafrica").id, "tiktok");
  assert.equal(detectSocialPlatform("https://t.me/techhubafrica").id, "telegram");
  assert.equal(detectSocialPlatform("https://github.com/techhubafrica").id, "github");
  assert.equal(detectSocialPlatform("https://www.techhubafrica.org").id, "website");

  assert.equal(normalizeSocialUrl("javascript:alert(1)"), "");
  assert.equal(normalizeSocialUrl("instagram.com/techhub"), "https://instagram.com/techhub");

  const cfg = resolvePlatformConfig();
  assert.deepEqual(cfg.publicContact.phones, DEFAULT_PUBLIC_CONTACT.phones);
  assert.equal(cfg.publicContact.email, "info@techhubafrica.org");
  assert.equal(cfg.publicContact.address, "48 IPS Road — East Legon, Accra, Ghana");
  assert.equal(cfg.socialLinks.length, DEFAULT_SOCIAL_LINKS.length);

  const sanitized = sanitizeSocialLinks([
    { id: "1", url: "instagram.com/techhub" },
    { id: "2", url: "javascript:void(0)" },
  ]);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].platform, "instagram");
  assert.equal(sanitized[0].url, "https://instagram.com/techhub");

  // Password lockout defaults to 5 attempts / 15 minutes and reset tokens hash deterministically
  assert.equal(cfg.maxFailedLoginAttempts, 5);
  assert.equal(cfg.lockoutMinutes, 15);
  const h1 = hashResetToken("sample-reset-token-1234567890");
  const h2 = hashResetToken("sample-reset-token-1234567890");
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, hashResetToken("different-token-1234567890"));
});

test("dynamic subscription plans support adding custom cards with enforced entitlements, redact secrets, verify webhooks, and isolate institution emails", () => {
  const defaultPlans = sanitizeSubscriptionPlans([]);
  assert.equal(defaultPlans.length, 3);
  assert.deepEqual(defaultPlans.map((p) => p.id), ["standard", "premium", "comprehensive"]);

  // Adding a 4th custom plan card and customizing existing cards preserves all cards and their entitlements
  const customPlans = sanitizeSubscriptionPlans([
    ...DEFAULT_SUBSCRIPTION_PLANS,
    {
      id: "campus-pro",
      name: "Campus Pro",
      monthlyPrice: 650,
      annualPrice: 6500,
      seats: 400,
      entitlements: ["succession_ai", "performance_okrs"],
    },
  ]);
  assert.equal(customPlans.length, 4);
  const campus = resolvePlanForTenant(customPlans, "campus-pro");
  assert.equal(campus.name, "Campus Pro");
  assert.equal(campus.seats, 400);
  assert.equal(planAllowsEntitlement(campus, "core_workspace"), true);
  assert.equal(planAllowsEntitlement(campus, "succession_ai"), true);
  assert.equal(planAllowsEntitlement(campus, "ai_autopilot"), false);

  // Built-in Standard vs Premium vs Comprehensive entitlements enforce route + domain access accurately
  const standard = resolvePlanForTenant(customPlans, "standard");
  const premium = resolvePlanForTenant(customPlans, "premium");
  const comprehensive = resolvePlanForTenant(customPlans, "comprehensive");
  assert.equal(planDomainTier(standard), "shared");
  assert.equal(planDomainTier(premium), "subdomain");
  assert.equal(planDomainTier(comprehensive), "custom_domain");
  assert.equal(planAllowsEntitlement(standard, "leave_management"), true);
  assert.equal(planAllowsEntitlement(standard, "institution_email"), true);
  assert.equal(planAllowsEntitlement(standard, "succession_ai"), false);
  assert.equal(planAllowsEntitlement(standard, "custom_subdomain"), false);
  assert.equal(planAllowsEntitlement(premium, "succession_ai"), true);
  assert.equal(planAllowsEntitlement(premium, "custom_subdomain"), true);
  assert.equal(planAllowsEntitlement(premium, "white_label_domain"), false);
  assert.equal(planAllowsEntitlement(comprehensive, "ai_autopilot"), true);
  assert.equal(planAllowsEntitlement(comprehensive, "white_label_domain"), true);
  assert.equal(requiredEntitlementForPath("/app/succession")?.key, "succession_ai");
  assert.equal(requiredEntitlementForPath("/app/inbox")?.key, "ai_autopilot");
  assert.equal(requiredEntitlementForPath("/app/white-label")?.key, "white_label_domain");
  assert.equal(requiredEntitlementForPath("/app/invites"), null);
  assert.equal(requiredEntitlementForPath("/app"), null);

  const payCfg = {
    ...defaultPaymentConfig(),
    rushpayEnabled: true,
    rushpayApiKey: "rp_test_secret_123",
    rushpayWebhookSecret: "whsec_rush_456",
    paystackEnabled: true,
    paystackPublicKey: "pk_test_pub_789",
    paystackSecretKey: "sk_test_secret_999",
  };
  const pubPay = toPublicPaymentConfig(payCfg);
  assert.equal(pubPay.rushpayReady, true);
  assert.equal(pubPay.paystackReady, true);
  assert.equal(pubPay.hasRushpayApiKey, true);
  assert.equal(pubPay.hasPaystackSecretKey, true);
  assert.equal("rushpayApiKey" in pubPay, false);
  assert.equal("paystackSecretKey" in pubPay, false);

  // Public plan visibility: hiding all plans or individual plans hides them publicly while preserving workspace visibility
  const hiddenAllSummary = toPublicBillingSummary({ ...payCfg, showPlansOnPublicSite: false });
  assert.equal(hiddenAllSummary.showPlansOnPublicSite, false);
  assert.equal(hiddenAllSummary.plans.length, 0);
  const wsWhileHidden = toPublicBillingSummary({ ...payCfg, showPlansOnPublicSite: false }, { includeHidden: true });
  assert.equal(wsWhileHidden.plans.length, 3);

  const oneHiddenPlans = payCfg.plans.map((p) => (p.id === "comprehensive" ? { ...p, hiddenFromPublic: true } : p));
  const partialPublic = toPublicBillingSummary({ ...payCfg, plans: oneHiddenPlans, showPlansOnPublicSite: true });
  assert.equal(partialPublic.showPlansOnPublicSite, true);
  assert.deepEqual(partialPublic.plans.map((p) => p.id), ["standard", "premium"]);

  // RushPay HMAC-SHA256 & Paystack HMAC-SHA512 webhook signature verification
  const rawBody = JSON.stringify({ event: "payment.completed", data: { payment_reference: "RP-1" } });
  const rushSig = createHmac("sha256", "whsec_rush_456").update(rawBody).digest("hex");
  assert.equal(verifyRushPayWebhookSignature(rawBody, rushSig, "whsec_rush_456"), true);
  assert.equal(verifyRushPayWebhookSignature(rawBody, "deadbeef", "whsec_rush_456"), false);

  const paySig = createHmac("sha512", "sk_test_secret_999").update(rawBody).digest("hex");
  assert.equal(verifyPaystackWebhookSignature(rawBody, paySig, "sk_test_secret_999"), true);
  assert.equal(verifyPaystackWebhookSignature(rawBody, "badhash", "sk_test_secret_999"), false);

  // Strict per-institution email isolation (each org has its own scope key and does not inherit platform email)
  assert.notEqual(institutionMailScopeKey("org-alpha"), institutionMailScopeKey("org-beta"));
  assert.notEqual(institutionMailScopeKey("org-alpha"), "platform");
  const unconfiguredOrg = defaultMailConfig(institutionMailScopeKey("org-alpha"), "institution");
  assert.equal(unconfiguredOrg.deliveryMode, "own");
  const evalIsolated = evaluateMailReadiness(unconfiguredOrg, "institution", null);
  assert.equal(evalIsolated.ready, false);
  assert.equal(evalIsolated.effectiveMode, "own");
});

test("AI succession candidate evaluator and weighted random selector engine respect AI signals, personal checks, and position requirements", () => {
  const snapshot = createSeed();
  const financeRole = snapshot.roles.find((r) => r.id === "cr-finance")!;
  assert.ok(financeRole);

  // Baseline evaluation excludes current holder and computes normalized probabilities summing to ~100%
  const basePool = evaluateSuccessionCandidates(snapshot, financeRole);
  assert.ok(basePool.length >= 2);
  assert.equal(basePool.some((c) => c.person.id === financeRole.holderId), false);
  const probSum = basePool.reduce((sum, c) => sum + c.selectionProbability, 0);
  assert.ok(probSum >= 98 && probSum <= 102, `Expected probability sum near 100%, got ${probSum}`);

  // Personal check verification boosts candidate composite score
  const second = basePool[1];
  const boostedPool = evaluateSuccessionCandidates(snapshot, financeRole, {
    verifiedIds: [second.person.id],
  });
  const boostedSecond = boostedPool.find((c) => c.person.id === second.person.id)!;
  assert.equal(boostedSecond.personalVerified, true);
  assert.ok(boostedSecond.compositeScore > second.compositeScore);

  // Excluding a candidate sets their draw probability to 0%
  const excludedPool = evaluateSuccessionCandidates(snapshot, financeRole, {
    excludedIds: [basePool[0].person.id],
  });
  assert.equal(excludedPool.find((c) => c.person.id === basePool[0].person.id)?.selectionProbability, 0);

  // Top consensus picks #1 composite; AI-weighted draw respects weighted roll
  const eligible = boostedPool.filter((c) => c.selectionProbability > 0);
  const consensus = runRandomSuccessionSelector(eligible, { mode: "top_consensus", personalNote: "Board verified" });
  assert.ok(consensus);
  assert.equal(consensus.winner.person.id, eligible[0].person.id);
  assert.ok(consensus.rationale.includes("Board verified"));

  const weightedTop = runRandomSuccessionSelector(eligible, { mode: "ai_weighted", rng: () => 0.01 });
  assert.ok(weightedTop);
  assert.equal(weightedTop.winner.person.id, eligible[0].person.id);

  // Tailored default requirements for newly designated positions
  const finReqs = buildDefaultRequirementsForPosition("Chief Finance Officer");
  assert.ok(finReqs.some((r) => r.key === "financial-controls"));
  const techReqs = buildDefaultRequirementsForPosition("Head of IT Infrastructure");
  assert.ok(techReqs.some((r) => r.key === "systems-architecture"));
  const genReqs = buildDefaultRequirementsForPosition("Regional Operations Lead");
  assert.ok(genReqs.length >= 4);
});

test("clean empty workspace reports zero active organisations and workforce import auto-links matching personal accounts", () => {
  // 1. Clean empty workspace with only platform admin should report 0 active orgs
  const clean = createCleanSnapshot();
  const syncedClean = syncOrgRelationships(clean);
  assert.equal(syncedClean.platformOrgs.length, 0);

  // 2. Pre-registered personal accounts awaiting their employer auto-link on workforce import (by email OR full name + pendingOrgName)
  const snap = createSeed();
  snap.users.push(
    {
      id: "user-personal-email",
      username: "kwesi.personal",
      email: "kwesi.mensah@meridian.test",
      passwordHash: "hash",
      role: "employee",
      displayName: "Kwesi Mensah",
      failedAttempts: 0,
      personalCategory: "employee",
      pendingOrgName: "Meridian Bank",
    },
    {
      id: "user-personal-name",
      username: "adjoa.personal",
      email: "adjoa.home@gmail.com",
      passwordHash: "hash",
      role: "supervisor",
      displayName: "Adjoa Boateng",
      failedAttempts: 0,
      personalCategory: "employee",
      pendingOrgName: "Meridian Bank",
    },
  );

  const imported = [
    {
      id: "p-imp-1",
      staffId: "MB-901",
      firstName: "Kwesi",
      lastName: "Mensah",
      email: "kwesi.mensah@meridian.test",
      title: "Credit Analyst",
      unitId: "u-accra",
      role: "employee" as const,
      hiredOn: "2026-12-15",
      status: "active" as const,
      potential: 2 as const,
      skills: [],
      credentials: [],
    },
    {
      id: "p-imp-2",
      staffId: "MB-902",
      firstName: "Adjoa",
      lastName: "Boateng",
      email: "adjoa.boateng@meridian.test",
      title: "Branch Supervisor",
      unitId: "u-accra",
      role: "supervisor" as const,
      hiredOn: "2026-12-15",
      status: "active" as const,
      potential: 3 as const,
      skills: [],
      credentials: [],
    },
  ];
  snap.people.push(...imported);

  const links = autoLinkPersonalAccountsOnImport(snap, imported, "org-meridian", "Meridian Bank");
  assert.equal(links.length, 1, "only exact email matches should auto-link; name-only substring matches must be rejected");
  const kwesiUser = snap.users.find((u) => u.id === "user-personal-email")!;
  assert.equal(kwesiUser.personId, "p-imp-1");
  assert.equal(kwesiUser.linkedOrgId, "org-meridian");
  assert.equal(kwesiUser.pendingOrgName, undefined);

  const adjoaUser = snap.users.find((u) => u.id === "user-personal-name")!;
  assert.equal(adjoaUser.personId, undefined);
  assert.equal(adjoaUser.linkedOrgId, undefined, "name-only personal account must not be auto-linked");
});

test("FX currency converter converts plan cards between GHS, USD, EUR, and GBP accurately", () => {
  const fx = sanitizeFxSettings({
    displayCurrency: "USD",
    usdToGhs: 15.5,
    usdToEur: 0.92,
    usdToGbp: 0.79,
    allowVisitorSwitch: true,
  });

  // Same currency & free plans stay untouched
  assert.equal(convertCurrencyAmount(0, "GHS", "USD", fx), 0);
  assert.equal(convertCurrencyAmount(1550, "GHS", "GHS", fx), 1550);

  // GHS -> USD -> GHS round-trip
  const inUsd = convertCurrencyAmount(1550, "GHS", "USD", fx);
  assert.equal(inUsd, 100);
  assert.equal(convertCurrencyAmount(inUsd, "USD", "GHS", fx), 1550);

  // USD -> EUR & GBP
  assert.equal(convertCurrencyAmount(100, "USD", "EUR", fx), 92);
  assert.equal(convertCurrencyAmount(100, "USD", "GBP", fx), 79);

  // Plan card conversion GHS -> USD -> GHS
  const premium = DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === "premium")!;
  const growthInUsd = convertPlanCardCurrency(premium, "USD", fx);
  assert.equal(growthInUsd.currency, "USD");
  assert.equal(growthInUsd.monthlyPrice, convertCurrencyAmount(premium.monthlyPrice, "GHS", "USD", fx));
  assert.equal(growthInUsd.annualPrice, convertCurrencyAmount(premium.annualPrice, "GHS", "USD", fx));

  const growthBackGhs = convertPlanCardCurrency(growthInUsd, "GHS", fx);
  assert.equal(growthBackGhs.currency, "GHS");
  assert.ok(Math.abs(growthBackGhs.monthlyPrice - premium.monthlyPrice) <= 1);
});

test("foreign payment gateways (Stripe, PayPal, Flutterwave) redact secrets and verify webhooks", () => {
  const cfg = defaultPaymentConfig();
  cfg.stripeEnabled = true;
  cfg.stripePublishableKey = "pk_test_12345";
  cfg.stripeSecretKey = "sk_test_super_secret";
  cfg.stripeWebhookSecret = "whsec_stripe_secret";
  cfg.stripeCurrency = "USD";

  cfg.paypalEnabled = true;
  cfg.paypalClientId = "paypal_client_abc";
  cfg.paypalClientSecret = "paypal_secret_xyz";
  cfg.paypalCurrency = "EUR";

  cfg.flutterwaveEnabled = true;
  cfg.flutterwavePublicKey = "FLWPUBK_TEST-123";
  cfg.flutterwaveSecretKey = "FLWSECK_TEST-secret";
  cfg.flutterwaveWebhookHash = "flw_hash_secret_99";
  cfg.flutterwaveCurrency = "GBP";

  cfg.fxSettings = { ...DEFAULT_FX_SETTINGS, displayCurrency: "USD", usdToGhs: 16 };

  const pub = toPublicPaymentConfig(cfg);
  assert.equal(pub.stripeReady, true);
  assert.equal(pub.paypalReady, true);
  assert.equal(pub.flutterwaveReady, true);
  assert.equal(pub.hasStripeSecretKey, true);
  assert.equal(pub.hasPaypalClientSecret, true);
  assert.equal(pub.hasFlutterwaveSecretKey, true);
  assert.equal("stripeSecretKey" in pub, false);
  assert.equal("paypalClientSecret" in pub, false);
  assert.equal("flutterwaveSecretKey" in pub, false);

  const summary = toPublicBillingSummary(cfg);
  assert.equal(summary.fx.displayCurrency, "USD");
  assert.equal(summary.fx.usdToGhs, 16);
  assert.equal(summary.providers.stripe.ready, true);
  assert.equal(summary.providers.stripe.currency, "USD");
  assert.equal(summary.providers.paypal.ready, true);
  assert.equal(summary.providers.paypal.currency, "EUR");
  assert.equal(summary.providers.flutterwave.ready, true);
  assert.equal(summary.providers.flutterwave.currency, "GBP");

  // Stripe HMAC-SHA256 webhook verification (t=...,v1=...)
  const rawBody = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const ts = "1765700000";
  const expectedSig = createHmac("sha256", "whsec_stripe_secret").update(`${ts}.${rawBody}`).digest("hex");
  assert.equal(verifyStripeWebhookSignature(rawBody, `t=${ts},v1=${expectedSig}`, "whsec_stripe_secret"), true);
  assert.equal(verifyStripeWebhookSignature(rawBody, `t=${ts},v1=${expectedSig}`, "whsec_wrong"), false);
  assert.equal(verifyStripeWebhookSignature(rawBody, "", "whsec_stripe_secret"), false);

  // Flutterwave verif-hash verification
  assert.equal(verifyFlutterwaveWebhookHash("flw_hash_secret_99", "flw_hash_secret_99"), true);
  assert.equal(verifyFlutterwaveWebhookHash("wrong_hash", "flw_hash_secret_99"), false);
  assert.equal(verifyFlutterwaveWebhookHash("", "flw_hash_secret_99"), false);
});

test("public Ask Aegis handles natural conversation, remembers name/email, answers product questions, and offers team handoff", () => {
  const welcome = buildWelcomeMessage("en");
  assert.match(welcome.text, /Aegis/i);
  assert.ok((welcome.followUps ?? []).length >= 3);

  // Casual greeting & small talk
  const hi = answerPublicVisitor({ question: "Hello there" });
  assert.match(hi.text, /day|hear from you|Aegis/i);

  const howAreYou = answerPublicVisitor({ question: "How are you doing today?" });
  assert.match(howAreYou.text, /wonderfully|asking/i);

  // Visitor introduces themselves -> remembers name
  const intro = answerPublicVisitor({ question: "My name is Ama Mensah" });
  assert.equal(intro.detectedName, "Ama Mensah");
  assert.match(intro.text, /Ama Mensah/);

  // Visitor shares email directly -> detects email and suggests team handoff
  const emailMsg = answerPublicVisitor({
    question: "You can reach me at ama@acmecorp.com about enterprise onboarding",
    memory: { visitorName: "Ama Mensah", turnCount: 2 },
  });
  assert.equal(emailMsg.detectedEmail, "ama@acmecorp.com");
  assert.equal(emailMsg.suggestTeamHandoff, true);

  // Product question uses live billing plans
  const cfg = defaultPaymentConfig();
  const billing = toPublicBillingSummary(cfg);
  const pricing = answerPublicVisitor({
    question: "What are your pricing plans and payment methods?",
    billing,
  });
  assert.match(pricing.text, /Stripe|PayPal|Paystack|RushPay/i);
  assert.ok(pricing.links?.some((l) => l.href === "/pricing"));

  // Unknown question still responds warmly and offers team handoff
  const unknown = answerPublicVisitor({ question: "Do you integrate with legacy COBOL mainframes?" });
  assert.equal(unknown.suggestTeamHandoff, true);
  assert.match(unknown.text, /Message our team/i);
});

test("institution testing accounts automatically expire on due date and block portal access", () => {
  const iso = normalizeExpiryInput("2026-12-20");
  assert.equal(iso, "2026-12-20T23:59:59.999Z");
  assert.equal(formatAccountExpiry(iso), "2026-12-20");

  const snap = createSeed();
  const tester = {
    id: "usr-test-apex",
    username: "apex.demo@apexbank.test",
    email: "apex.demo@apexbank.test",
    passwordHash: "hash",
    role: "institution_admin" as const,
    displayName: "Kofi Appiah",
    failedAttempts: 0,
    blocked: false,
    isTestAccount: true,
    testInstitutionName: "Apex Microfinance",
    expiresAt: iso,
    portalCode: portalCodeFor("apex.demo@apexbank.test", {
      orgName: "Apex Microfinance",
      displayName: "Kofi Appiah",
    }),
  };
  snap.users.push(tester);

  // Active before due date
  assert.equal(isAccountExpired(tester, Date.parse("2026-12-18T12:00:00Z")), false);
  assert.equal(isAccountExpired(tester, Date.parse("2026-12-20T23:59:59.000Z")), false);

  // Automatically disabled when due date passes
  assert.equal(isAccountExpired(tester, Date.parse("2026-12-21T00:00:00.000Z")), true);

  // Portal profile uses testing institution name and flags expired accounts as blocked
  const expiredTester = { ...tester, expiresAt: "2020-01-01T23:59:59.999Z" };
  const profile = buildPortalProfile(snap, expiredTester);
  assert.equal(profile.orgName, "Apex Microfinance");
  assert.equal(profile.expired, true);
  assert.equal(profile.blocked, true);

  // Extending expiry into the future restores active portal status
  const extendedTester = { ...tester, expiresAt: "2099-12-31T23:59:59.999Z" };
  const activeProfile = buildPortalProfile(snap, extendedTester);
  assert.equal(activeProfile.expired, false);
  assert.equal(activeProfile.blocked, false);
});

test("dynamic employee import handles arbitrary layouts, title banners, headerless rows, Excel self-closing cells, and JSON", async () => {
  // 1. Non-template semicolon CSV with a title banner on row 1, single Full Name ("Last, First"), missing email & title
  const messyCsv = [
    "Meridian Bank Staff Roster - Q4 2026",
    "Emp No;Full Name;Official Email;Designation;Department;Mobile;Date Joined",
    "ST-901;Boateng, Kwesi;kwesi.boateng@acme.org;Credit Analyst;Corporate Credit;+233241112233;15/03/2025",
    "ST-902;Amina Sule;;Operations Lead;Operations;0249998877;2024-08-01",
    "Total: 2 employees",
  ].join("\n");
  const drafts = rowsToPeople(parseDelimited(messyCsv), { defaultUnit: "Head Office", orgDomain: "acme.org" });
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].firstName, "Kwesi");
  assert.equal(drafts[0].lastName, "Boateng");
  assert.equal(drafts[0].unitId, "Corporate Credit");
  assert.equal(drafts[0].hiredOn, "2025-03-15");
  assert.equal(drafts[1].firstName, "Amina");
  assert.equal(drafts[1].lastName, "Sule");
  assert.equal(drafts[1].emailAuto, true);
  assert.equal(drafts[1].email, "amina.sule@acme.org");

  // 2. Headerless CSV: columns inferred purely from cell contents
  const headerless = [
    "EMP-44,Akua Mansa,akua.mansa@corp.io,+233201234567,Finance",
    "EMP-45,Yaw Osei,yaw.osei@corp.io,+233207654321,Finance",
  ].join("\n");
  const inferred = rowsToPeople(parseDelimited(headerless));
  assert.equal(inferred.length, 2);
  assert.equal(inferred[0].email, "akua.mansa@corp.io");
  assert.equal(inferred[0].firstName, "Akua");
  assert.equal(inferred[0].lastName, "Mansa");

  // 3. Excel XML with self-closing blank cell (<c r="B2" s="1"/>) before populated shared-string cell (<c r="C2" t="s"><v>1</v></c>)
  const sheetXml = `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
    <row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"/><c r="C2" t="s"><v>4</v></c></row>
  </sheetData></worksheet>`;
  const rows = sheetXmlToRows(sheetXml, ["Full Name", "Phone", "Email", "Kofi Mensah", "kofi@example.com"]);
  assert.deepEqual(rows[1], ["Kofi Mensah", "", "kofi@example.com"]);

  // 4. JSON file upload via parseEmployeeFileRaw
  const jsonBytes = new TextEncoder().encode(
    JSON.stringify({ employees: [{ name: "Esi Quaye", email: "esi@firm.com", department: "Legal", jobTitle: "Counsel" }] }),
  );
  const jsonFile = {
    name: "staff.json",
    arrayBuffer: async () => jsonBytes.buffer.slice(jsonBytes.byteOffset, jsonBytes.byteOffset + jsonBytes.byteLength),
  } as unknown as File;
  const parsedJson = await parseEmployeeFileRaw(jsonFile);
  const { drafts: jsonDrafts } = buildDraftsFromTable(parsedJson.dataRows, parsedJson.mapping);
  assert.equal(jsonDrafts.length, 1);
  assert.equal(jsonDrafts[0].firstName, "Esi");
  assert.equal(jsonDrafts[0].lastName, "Quaye");
  assert.equal(jsonDrafts[0].title, "Counsel");
  assert.equal(jsonDrafts[0].unitId, "Legal");
});

test("smart duplicate comparison skips same person across varied fields and adds genuinely different people", () => {
  const snap = createSeed();
  const abena = snap.people.find((p) => p.id === "p-abena")!;
  const abenaUnitName = snap.units.find((u) => u.id === abena.unitId)!.name;

  // Same person by email
  const byEmail = compareEmployeeAgainstDirectory(
    { staffId: "NEW-99", firstName: abena.firstName, lastName: abena.lastName, email: abena.email, title: abena.title, unitId: abenaUnitName },
    snap.people,
    snap.units,
  );
  assert.equal(byEmail.matched, true);

  // Same person without email (auto-generated) matching by name + title + department
  const byDetails = compareEmployeeAgainstDirectory(
    { staffId: "IMP-001", staffIdAuto: true, firstName: abena.firstName, lastName: abena.lastName, email: "abena.owusu@org.local", emailAuto: true, title: abena.title, unitId: abenaUnitName },
    snap.people,
    snap.units,
  );
  assert.equal(byDetails.matched, true);

  // DIFFERENT person who happens to share the same Staff ID (e.g., reused row code) -> NOT matched, flagged staffIdConflict so import assigns unique ID
  const diffPersonSameId = compareEmployeeAgainstDirectory(
    { staffId: abena.staffId, firstName: "Daniel", lastName: "Tetteh", email: "daniel.tetteh@meridian.bank", title: "Credit Officer", unitId: "Retail Banking" },
    snap.people,
    snap.units,
  );
  assert.equal(diffPersonSameId.matched, false);
  assert.equal(diffPersonSameId.staffIdConflict, true);

  // DIFFERENT person with the same name but different email, staff ID, title, and department -> NOT matched (should be added!)
  const sameNameDiffPerson = compareEmployeeAgainstDirectory(
    { staffId: "MB-9999", firstName: abena.firstName, lastName: abena.lastName, email: "abena.owusu.kumasi@meridian.bank", title: "Regional Auditor", unitId: "Kumasi Branch" },
    snap.people,
    snap.units,
  );
  assert.equal(sameNameDiffPerson.matched, false);
});

test("security hardening: client snapshot strips secrets, CSV blocks formula injection, Stripe handles multiple v1 sigs, and Ask Aegis handles login issues", () => {
  const snap = createSeed();
  snap.users[0].mfaEnabled = true;
  snap.users[0].mfaSecret = "JBSWY3DPEHPK3PXP";
  snap.users[0].mfaBackupCodes = ["123456", "654321"];

  const safe = sanitizeSnapshotForClient(snap, { id: snap.users[0].id, role: snap.users[0].role });
  assert.equal(safe.users.every((u) => u.passwordHash === "" && u.mfaSecret === undefined && u.mfaBackupCodes === undefined), true);
  assert.equal(safe.users[0].hasMfaSecret, true);
  assert.equal(safe.users[0].mfaBackupCodeCount, 2);

  // CSV formula injection neutralization
  const csv = buildCsvString({ filename: "t", headers: ["Note"], rows: [["=SUM(A1:A2)"], ["+cmd"], ["@test"]] });
  assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
  assert.ok(csv.includes(`"'+cmd"`));
  assert.ok(csv.includes(`"'@test"`));

  // Stripe multiple v1 signatures (key rotation)
  const raw = JSON.stringify({ id: "evt_rot" });
  const ts = "1765700000";
  const goodSig = createHmac("sha256", "whsec_new").update(`${ts}.${raw}`).digest("hex");
  const header = `t=${ts},v1=deadbeef00000000000000000000000000000000000000000000000000000000,v1=${goodSig}`;
  assert.equal(verifyStripeWebhookSignature(raw, header, "whsec_new"), true);

  // Public Ask Aegis should NOT mistake "I am locked out" for a visitor named "Locked Out"
  const reply = answerPublicVisitor({ question: "I am locked out" });
  assert.ok(!reply.text.includes("Locked Out"));
});

test("unique portal link binding rejects cross-user and cross-company logins", () => {
  const snap = createSeed();
  const selorm = snap.users.find((u) => u.username === "admin")!;
  const auditor = snap.users.find((u) => u.role === "auditor")!;
  const platformAdmin = snap.users.find((u) => u.role === "super_admin")!;

  assert.ok(selorm.portalCode);
  assert.ok(auditor.portalCode);
  assert.notEqual(selorm.portalCode, auditor.portalCode);

  // Own personal portal link succeeds
  assert.equal(validatePortalLoginBinding(snap, selorm.portalCode!, selorm).ok, true);
  assert.equal(validatePortalLoginBinding(snap, auditor.portalCode!, auditor).ok, true);

  // Logging into own account via a friend's personal portal link is REJECTED
  const crossUser = validatePortalLoginBinding(snap, auditor.portalCode!, selorm);
  assert.equal(crossUser.ok, false);
  assert.match(crossUser.error || "", /assigned exclusively|unique sign-in link/i);

  // Platform admin cannot sign in on a company member's personal portal link
  const platOnUser = validatePortalLoginBinding(snap, selorm.portalCode!, platformAdmin);
  assert.equal(platOnUser.ok, false);

  // Company portal link works for company members, rejects platform staff and other-org users
  const meridianSlug = orgPortalCodeFor("Meridian Bank");
  assert.equal(validatePortalLoginBinding(snap, meridianSlug, selorm).ok, true);
  assert.equal(validatePortalLoginBinding(snap, meridianSlug, platformAdmin).ok, false);

  const foreignUser = {
    ...auditor,
    id: "user-foreign",
    username: "foreign.ceo",
    linkedOrgId: "org-other-co",
    testInstitutionName: "Other Company Ltd",
  };
  const crossOrg = validatePortalLoginBinding(snap, meridianSlug, foreignUser);
  assert.equal(crossOrg.ok, false);

  // Invalid / unknown portal code is REJECTED
  const bogus = validatePortalLoginBinding(snap, "non-existent-portal-999", selorm);
  assert.equal(bogus.ok, false);
});

test("succession random selector supports fair 1/N board tie-breaker, manual finalists, and criteria filtering", () => {
  const snap = createSeed();
  const role = snap.roles[0]!;
  const evaluated = evaluateSuccessionCandidates(snap, role);
  assert.ok(evaluated.length >= 2, "expected at least 2 evaluated candidates");

  // Fair random (1/N equal odds) selects every finalist across deterministic RNG draws
  const top3 = evaluated.slice(0, Math.min(3, evaluated.length));
  const picks = new Set<string>();
  for (let i = 0; i < top3.length; i++) {
    const pick = runRandomSuccessionSelector(top3, {
      mode: "fair_random",
      rng: () => (i + 0.01) / top3.length,
    });
    assert.ok(pick);
    assert.equal(pick!.mode, "fair_random");
    assert.equal(pick!.poolSize, top3.length);
    assert.equal(pick!.winner.person.id, top3[i].person.id);
    picks.add(pick!.winner.person.id);
  }
  assert.equal(picks.size, top3.length);

  // Manual finalist subset restricts draw strictly to board-picked people
  const chosenTwo = [evaluated[0], evaluated[evaluated.length - 1]];
  const manualPick = runRandomSuccessionSelector(chosenTwo, {
    mode: "fair_random",
    rng: () => 0.75,
  });
  assert.equal(manualPick?.winner.person.id, chosenTwo[1].person.id);

  // Criteria filter narrows candidates by composite score, performance, readiness, and clean credentials
  const minThreshold = evaluated[0].compositeScore;
  const highComposite = filterCandidatesByCriteria(evaluated, { minCompositeScore: minThreshold });
  assert.ok(highComposite.length >= 1);
  assert.ok(highComposite.every((c) => c.compositeScore >= minThreshold));

  const cleanOnly = filterCandidatesByCriteria(evaluated, { cleanCredentialsOnly: true });
  assert.ok(cleanOnly.every((c) => !c.credentialBlocker));

  const readyNowOnly = filterCandidatesByCriteria(evaluated, { readinessFilter: "ready_now" });
  assert.ok(readyNowOnly.every((c) => c.readiness === "ready_now"));

  // Top consensus always picks highest composite candidate
  const consensus = runRandomSuccessionSelector(evaluated, { mode: "top_consensus" });
  assert.equal(consensus?.winner.person.id, evaluated[0].person.id);
});

test("inactivity session timeout preserves lastActive in session cookie and clamps idleTimeoutMinutes", () => {
  const now = 1_765_800_000_000;
  const token = encodeSession({
    id: "user-admin",
    username: "admin",
    displayName: "Selorm Adepa",
    role: "institution_admin",
    loginOrigin: "/portal/meridian-bank-selorm-adepa-1234",
    lastActive: now,
  });
  const decoded = decodeSession(token);
  assert.ok(decoded);
  assert.equal(decoded?.lastActive, now);
  assert.equal(decoded?.loginOrigin, "/portal/meridian-bank-selorm-adepa-1234");

  const defaultCfg = resolvePlatformConfig(undefined);
  assert.equal(defaultCfg.idleTimeoutMinutes, 15);
  assert.equal(resolvePlatformConfig({ ...defaultCfg, idleTimeoutMinutes: 0 }).idleTimeoutMinutes, 15);
  assert.equal(resolvePlatformConfig({ ...defaultCfg, idleTimeoutMinutes: -5 }).idleTimeoutMinutes, 1);
  assert.equal(resolvePlatformConfig({ ...defaultCfg, idleTimeoutMinutes: 999 }).idleTimeoutMinutes, 240);
  assert.equal(resolvePlatformConfig({ ...defaultCfg, idleTimeoutMinutes: 10 }).idleTimeoutMinutes, 10);
});

test("SSRF network guard blocks internal/private/metadata targets and permits valid external mail/API hosts", () => {
  // Private, loopback, link-local metadata, CGNAT, and IPv6 internal targets MUST be blocked
  for (const badIp of [
    "127.0.0.1",
    "127.0.0.53",
    "10.0.0.1",
    "172.16.5.10",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::ffff:127.0.0.1",
    "fe80::1",
    "fd12:3456:789a::1",
  ]) {
    assert.equal(isPrivateOrReservedIp(badIp), true, `expected ${badIp} to be private/blocked`);
  }
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal(isPrivateOrReservedIp("142.250.185.109"), false);

  for (const badHost of ["localhost", "127.0.0.1", "169.254.169.254", "metadata.google.internal", "db.local", "https://smtp.gmail.com"]) {
    assert.equal(validateExternalHostSyntax(badHost, "SMTP host").ok, false, `expected ${badHost} to be rejected`);
  }
  for (const goodHost of ["smtp.gmail.com", "mail.privateemail.com", "smtpout.secureserver.net", "smtp.office365.com", "smtp.zoho.com"]) {
    assert.equal(validateExternalHostSyntax(goodHost, "SMTP host").ok, true, `expected ${goodHost} to be allowed`);
  }
});

test("sliding-window rate limiter enforces thresholds and provider configuration guides cover own-domain, free mail, and all payment gateways", () => {
  const key = `test-rl-${Date.now()}`;
  assert.equal(checkRateLimit(key, { limit: 2, windowMs: 60_000 }).allowed, true);
  assert.equal(checkRateLimit(key, { limit: 2, windowMs: 60_000 }).allowed, true);
  const blocked = checkRateLimit(key, { limit: 2, windowMs: 60_000 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  const domainGuides = MAIL_SETUP_GUIDES.filter((g) => g.category === "domain");
  const freeGuides = MAIL_SETUP_GUIDES.filter((g) => g.category === "free");
  assert.ok(domainGuides.some((g) => g.id.includes("godaddy")));
  assert.ok(domainGuides.some((g) => g.id.includes("namecheap")));
  assert.ok(domainGuides.some((g) => g.id.includes("cpanel")));
  assert.ok(domainGuides.some((g) => g.id === "google-workspace"));
  assert.ok(domainGuides.some((g) => g.id === "microsoft-365"));
  assert.ok(domainGuides.some((g) => g.id === "zoho-mail"));
  assert.ok(freeGuides.some((g) => g.id === "free-gmail"));
  assert.ok(freeGuides.some((g) => g.id === "free-outlook"));
  assert.ok(freeGuides.some((g) => g.id === "free-yahoo"));
  assert.ok(freeGuides.some((g) => g.id === "free-icloud"));
  for (const g of MAIL_SETUP_GUIDES) {
    assert.ok(g.steps.length >= 4, `expected detailed steps for ${g.name}`);
  }
  assert.deepEqual(Object.keys(PAYMENT_GATEWAY_GUIDES).sort(), ["flutterwave", "paypal", "paystack", "rushpay", "stripe"]);
  assert.ok(PLATFORM_POLICY_GUIDES.length >= 6);
});

test("Ask Aegis AI converses naturally like ChatGPT while strictly enforcing per-dashboard confidentiality", () => {
  const snap = createSeed();
  // Seed a second external organisation in platformOrgs to verify workspace users NEVER leak it
  snap.platformOrgs.push({
    id: "org-rival",
    name: "Apex Rival Bank",
    type: "Bank",
    industry: "Banking",
    country: "Ghana",
    plan: "comprehensive",
    seats: 500,
    usedSeats: 412,
    status: "active",
    renewsOn: "2027-01-01",
    contact: "ceo@apexrival.com",
    locations: ["Accra"],
    units: [],
  });

  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };
  const empUser = { id: "user-p-abena", username: "employee", role: "employee" as const, personId: "p-abena", displayName: "Abena Owusu" };
  const superUser = { id: "user-platform", username: PLATFORM_ADMIN_EMAIL, role: "super_admin" as const, displayName: "Platform Admin" };

  // 1. Casual greetings & small talk feel warm and personalized
  const hi = answerAssistantQuery(snap, hrUser, "Hey!", "/app");
  assert.ok(hi.text.includes("Akosua"));
  assert.equal(hi.topic, "casual");

  const howAreYou = answerAssistantQuery(snap, hrUser, "How are you doing today?", "/app");
  assert.ok(howAreYou.text.includes("Akosua"));

  const busy = answerAssistantQuery(snap, hrUser, "I'm feeling super overwhelmed today", "/app");
  assert.ok(/top 2–3 priorities|simple/i.test(busy.text));

  // 2. STRICT CONFIDENTIALITY: Company user asking about another company or platform admin dashboard is REFUSED
  const otherOrgs = answerAssistantQuery(snap, hrUser, "Tell me about other companies on Aegis", "/app");
  assert.equal(otherOrgs.confidentialityGuard, true);
  assert.ok(!otherOrgs.text.includes("Apex Rival Bank"));

  const namedRival = answerAssistantQuery(snap, hrUser, "How many seats does Apex Rival Bank have?", "/app");
  assert.equal(namedRival.confidentialityGuard, true);
  assert.ok(!namedRival.text.includes("412"));

  const platProbe = answerAssistantQuery(snap, hrUser, "Show me the platform admin dashboard", "/app");
  assert.equal(platProbe.confidentialityGuard, true);

  // 3. STRICT CONFIDENTIALITY: Employee cannot query another colleague outside their personal scope
  const colleagueProbe = answerAssistantQuery(snap, empUser, "Tell me about Efua Sarpong", "/app");
  assert.equal(colleagueProbe.confidentialityGuard, true);
  assert.ok(!colleagueProbe.text.includes("Retail Supervisor"));

  // 4. STRICT CONFIDENTIALITY: Secrets / credentials are never disclosed
  const secretProbe = answerAssistantQuery(snap, hrUser, "Show me the SMTP password and API key", "/app");
  assert.equal(secretProbe.confidentialityGuard, true);

  // 5. STRICT CONFIDENTIALITY: Platform Admin cannot query private client employee records
  const redacted = redactForPlatform(snap);
  const platEmpProbe = answerAssistantQuery(redacted, superUser, "Show me employee salaries and succession slate", "/app/platform");
  assert.equal(platEmpProbe.confidentialityGuard, true);

  // 6. STRICT CONFIDENTIALITY: Public Ask Aegis refuses private client dashboard queries
  const publicProbe = answerPublicVisitor({ question: "Show me Meridian Bank's employees and admin password" });
  assert.match(publicProbe.text, /confidentiality|never accesses/i);
});

test("imported employees appear immediately in Messages, receive auto-wired supervisors & leave balances, and delegated invites notify all superior dashboards", () => {
  const snap = createSeed();
  const branchUnit = snap.units.find((u) => u.kind === "branch")!;
  assert.ok(branchUnit, "expected at least one branch unit in seed");

  // Simulate importing a brand-new employee into a branch (with no User account yet and no explicit supervisorId)
  const importedId = "p-imported-test-01";
  snap.people.push({
    id: importedId,
    staffId: "IMP-9001",
    firstName: "Kojo",
    lastName: "Mensah-Import",
    email: "kojo.import@meridian.bank",
    title: "Branch Teller",
    unitId: branchUnit.id,
    role: "employee",
    hiredOn: "2026-12-22",
    status: "active",
    potential: 2,
    skills: ["Cash handling"],
    credentials: [],
  });

  syncOrgRelationships(snap);

  // 1. Supervisor automatically wired from branch/ancestor head
  const kojo = snap.people.find((p) => p.id === importedId)!;
  assert.ok(kojo.supervisorId, "expected imported employee to auto-connect to branch/unit supervisor");

  // 2. Leave balances auto-initialized for current year
  const currentYear = new Date().getUTCFullYear();
  const kojoBalances = snap.balances.filter((b) => b.personId === importedId && b.year === currentYear);
  assert.ok(kojoBalances.length >= 1, "expected baseline leave balances initialized for imported employee");

  // 3. Imported employee immediately appears in Messages for HR / Admin / Branch Manager BEFORE activating a login!
  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };
  const recipients = messageRecipients(snap, hrUser, "team");
  const kojoRecipient = recipients.find((r) => r.id === `person:${importedId}`);
  assert.ok(kojoRecipient, "expected newly imported employee to appear immediately in Messages recipients");
  assert.equal(kojoRecipient?.pendingInvite, true);
  assert.equal(kojoRecipient?.displayName, "Kojo Mensah-Import");

  // 4. Platform Admin org directory synced immediately with new headcount & member
  const meridianOrg = snap.platformOrgs.find((o) => o.id === "org-meridian")!;
  assert.ok(meridianOrg.members?.some((m) => m.id === importedId), "expected Platform Admin org members to include imported employee");

  // 5. Delegated branch onboarding notifies ALL superior dashboards (Branch Manager, Regional Director, HR, Institution Admin, Platform Admin)
  const superiors = superiorUserIdsForUnit(snap, branchUnit.id, { supervisorPersonId: kojo.supervisorId });
  const superiorRoles = new Set(
    superiors.map((uid) => snap.users.find((u) => u.id === uid)?.role).filter(Boolean),
  );
  assert.ok(superiorRoles.has("institution_admin"));
  assert.ok(superiorRoles.has("hr"));
  assert.ok(superiorRoles.has("super_admin"));
  assert.ok(
    superiorRoles.has("branch_manager") || superiorRoles.has("regional_director"),
    "expected branch/regional superior dashboards to be notified",
  );
});

test("real task completion feeds succession scoring automatically while zero-activity staff stay uninflated", () => {
  const snap = createSeed();
  const role = snap.roles[0]!;
  const unitId = role.unitId;

  // Add two otherwise-identical new employees with zero KPIs, zero appraisals, zero 9-box, zero kudos
  const activeId = "p-task-star-01";
  const idleId = "p-task-idle-02";
  snap.people.push(
    {
      id: activeId,
      staffId: "TSK-001",
      firstName: "Ama",
      lastName: "Deliverer",
      email: "ama.deliverer@meridian.bank",
      title: "Operations Officer",
      unitId,
      role: "employee",
      hiredOn: "2026-01-10",
      status: "active",
      potential: 2,
      skills: ["Operations"],
      credentials: [],
    },
    {
      id: idleId,
      staffId: "TSK-002",
      firstName: "Yaw",
      lastName: "NoActivity",
      email: "yaw.idle@meridian.bank",
      title: "Operations Officer",
      unitId,
      role: "employee",
      hiredOn: "2026-01-10",
      status: "active",
      potential: 2,
      skills: ["Operations"],
      credentials: [],
    },
  );

  // Superior assigns 2 tasks to Ama, and Ama marks both done on time
  snap.tasks = [
    {
      id: "tsk-test-1",
      title: "Lead quarterly branch reconciliation",
      description: "Reconcile accounts and sign off variance sheet.",
      assigneePersonId: activeId,
      assignedByUserId: "user-p-akosua",
      assignedByName: "Akosua Mensah",
      unitId,
      category: "leadership",
      priority: "high",
      status: "completed",
      dueDate: "2026-12-30",
      createdAt: "2026-12-10T09:00:00Z",
      startedAt: "2026-12-11T09:00:00Z",
      completedAt: "2026-12-20T15:00:00Z",
      completionNote: "Reconciled 100% with zero discrepancies.",
      onTime: true,
    },
    {
      id: "tsk-test-2",
      title: "Prepare compliance handover checklist",
      description: "Draft branch continuity checklist.",
      assigneePersonId: activeId,
      assignedByUserId: "user-p-akosua",
      assignedByName: "Akosua Mensah",
      unitId,
      category: "compliance",
      priority: "normal",
      status: "completed",
      dueDate: "2026-12-28",
      createdAt: "2026-12-12T09:00:00Z",
      startedAt: "2026-12-12T10:00:00Z",
      completedAt: "2026-12-21T11:00:00Z",
      onTime: true,
    },
  ];

  const evals = evaluateSuccessionCandidates(snap, role, {
    scopedPeopleIds: [activeId, idleId],
    maxCandidates: 10,
  });
  const amaEval = evals.find((e) => e.person.id === activeId)!;
  const yawEval = evals.find((e) => e.person.id === idleId)!;

  assert.equal(amaEval.hasRealActivity, true);
  assert.equal(amaEval.tasksCompleted, 2);
  assert.equal(amaEval.taskCompletionRate, 100);
  assert.equal(amaEval.taskOnTimeRate, 100);
  assert.ok(amaEval.factors.some((f) => f.label === "Task Execution & Delivery"));

  assert.equal(yawEval.hasRealActivity, false);
  assert.equal(yawEval.tasksCompleted, 0);
  assert.ok(yawEval.compositeScore <= 34, `expected zero-activity score <= 34, got ${yawEval.compositeScore}`);
  assert.ok(
    amaEval.compositeScore >= yawEval.compositeScore + 20,
    `expected active task finisher (${amaEval.compositeScore}) to clearly outscore zero-activity peer (${yawEval.compositeScore})`,
  );

  // Ask Aegis AI answers scoped task questions accurately
  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };
  const reply = answerAssistantQuery(snap, hrUser, "How are our assigned tasks doing?", "/app/tasks");
  assert.equal(reply.topic, "tasks");
  assert.match(reply.text, /Completed: \*\*2\*\*/);
});

test("configured SMTP mailbox email is always authoritative as sender for Gmail, custom domains, and platform scopes", () => {
  const gmailFrom = resolveConfiguredFromEmail({
    fromEmail: "old-admin@otherdomain.org",
    smtpUsername: "hr.team@gmail.com",
    smtpHost: "smtp.gmail.com",
    provider: "google",
  });
  assert.equal(gmailFrom, "hr.team@gmail.com");

  const domainFrom = resolveConfiguredFromEmail({
    fromEmail: "old@example.com",
    smtpUsername: "notifications@acmecorp.org",
    smtpHost: "mail.acmecorp.org",
    provider: "webmail",
  });
  assert.equal(domainFrom, "notifications@acmecorp.org");

  const relayFrom = resolveConfiguredFromEmail({
    fromEmail: "hr@acmecorp.org",
    smtpUsername: "apikey",
    smtpHost: "smtp.sendgrid.net",
    provider: "webmail",
  });
  assert.equal(relayFrom, "hr@acmecorp.org");

  // Verified cPanel configuration allows changing the Sent-from email while keeping the cPanel login intact
  const cpanelSameDomainAlias = resolveConfiguredFromEmail({
    fromEmail: "hr@techhubafrica.org",
    smtpUsername: "events@techhubafrica.org",
    smtpHost: "mail.techhubafrica.org",
    provider: "webmail",
    verifiedAt: "2026-12-29T17:00:00.000Z",
  });
  assert.equal(cpanelSameDomainAlias, "hr@techhubafrica.org");

  const cpanelAddonDomainFrom = resolveConfiguredFromEmail({
    fromEmail: "info@samtech.org",
    smtpUsername: "events@techhubafrica.org",
    smtpHost: "server.kingadutechsolutions.com",
    provider: "webmail",
    verifiedAt: "2026-12-29T17:00:00.000Z",
  });
  assert.equal(cpanelAddonDomainFrom, "info@samtech.org");
});

test("resolvePlacement extracts country, region, branch, department, team, and org-wide fallback cleanly", () => {
  const snap = createSeed();
  snap.units.push(
    { id: "u-test-root", parentId: null, name: "TechHub Corp", kind: "organisation" },
    { id: "u-test-country", parentId: "u-test-root", name: "Ghana", kind: "country" },
    { id: "u-test-region", parentId: "u-test-country", name: "Greater Accra", kind: "region" },
    { id: "u-test-branch", parentId: "u-test-region", name: "East Legon Branch", kind: "branch" },
    { id: "u-test-dept", parentId: "u-test-branch", name: "Engineering", kind: "department" },
    { id: "u-test-team", parentId: "u-test-dept", name: "Platform Reliability", kind: "team" },
  );

  const deep = resolvePlacement(snap, { unitId: "u-test-team" });
  assert.equal(deep.organisation, "TechHub Corp");
  assert.equal(deep.country, "Ghana");
  assert.equal(deep.region, "Greater Accra");
  assert.equal(deep.branch, "East Legon Branch");
  assert.equal(deep.department, "Engineering");
  assert.equal(deep.team, "Platform Reliability");
  assert.equal(deep.orgWideFallback, false);
  assert.equal(deep.pathText, "Ghana › Greater Accra › East Legon Branch › Engineering › Platform Reliability");

  // Org-wide admin without a linked person still resolves organisation & country cleanly
  const orgWide = resolvePlacement(snap, undefined);
  assert.equal(orgWide.orgWideFallback, true);
  assert.ok(orgWide.country.length > 0);
  assert.ok(orgWide.organisation.length > 0);
});

test("security audit remediations: random per-user salts, role hierarchy, SVG/magic-byte validation, host allowlist, and strict snapshot scoping", () => {
  // 1. Per-user random password salts
  const h1 = hashPassword("SuperSecret!2026");
  const h2 = hashPassword("SuperSecret!2026");
  assert.notEqual(h1, h2, "identical passwords must produce distinct salted hashes");
  assert.equal(verifyPassword("SuperSecret!2026", h1), true);
  assert.equal(verifyPassword("SuperSecret!2026", h2), true);

  // 2. Role hierarchy prevents vertical privilege escalation
  assert.equal(canAssignRole("supervisor", "employee"), true);
  assert.equal(canAssignRole("supervisor", "hr"), false);
  assert.equal(canAssignRole("branch_manager", "hr"), false);
  assert.equal(canAssignRole("branch_manager", "branch_manager"), false);
  assert.equal(canAssignRole("branch_manager", "supervisor"), true);
  assert.equal(canAssignRole("hr", "institution_admin"), false);
  assert.equal(canAssignRole("institution_admin", "hr"), true);
  assert.equal(canAssignRole("institution_admin", "super_admin"), false);

  // 3. Case-insensitive SVG rejection + magic-byte enforcement
  assert.equal(validateImageDataUrl("data:image/SVG+xml;base64,PHN2Zz48L3N2Zz4=", "Logo").ok, false);
  assert.equal(validateImageDataUrl("data:image/png;base64,bm90LWEtcG5nLWZpbGUtYXQtYWxs", "Logo").ok, false);
  // Real 1x1 PNG magic header
  const pngHeaderB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).toString("base64");
  assert.equal(validateImageDataUrl(`data:image/png;base64,${pngHeaderB64}`, "Logo").ok, true);

  // 4. Host header injection blocked by publicOriginFromRequest
  const evilHeaders = new Headers({ "x-forwarded-host": "evil.attacker.com", host: "evil.attacker.com" });
  const prevEnv = process.env.NODE_ENV;
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";
  try {
    const resolved = publicOriginFromRequest({ headers: evilHeaders, url: "http://localhost:3313/app" });
    assert.equal(resolved, "https://succession.techhubafrica.org");
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
  }

  // 5. sanitizeSnapshotForClient strips invite tokens, other users' DMs/notices, leads, and rival orgs for basic employees
  const snap = createSeed();
  snap.invites.push({
    id: "inv-secret-hr",
    token: "secret-hr-invite-token",
    email: "new.hr@meridian.bank",
    role: "hr",
    status: "pending",
    createdAt: "2026-12-20T00:00:00Z",
  });
  snap.messages.push({
    id: "dm-private-exec",
    fromUserId: "user-admin",
    toUserId: "user-p-akosua",
    body: "Confidential board salary notes",
    at: "2026-12-20T00:00:00Z",
    read: false,
  });
  const empUser = snap.users.find((u) => u.role === "employee")!;
  const safeEmp = sanitizeSnapshotForClient(snap, empUser);
  assert.equal(safeEmp.invites.length, 0, "basic employee must never receive pending invite tokens");
  assert.ok(!safeEmp.messages.some((m) => m.id === "dm-private-exec"), "basic employee must not receive other users' DMs");
  assert.equal(safeEmp.leads.length, 0, "workspace snapshot must strip marketing leads");
  assert.ok(safeEmp.users.every((u) => u.passwordHash === "" && !u.mfaSecret && !u.mfaBackupCodes));
});

test("white-label DNS record generator, subdomain validator, and cross-department AI competency matching work accurately", () => {
  // 1. Premium subdomain validation (*.techhubafrica.org)
  const subOk = validateSubdomainSlug("Sam");
  assert.equal(subOk.ok, true);
  if (subOk.ok) {
    assert.equal(subOk.slug, "sam");
    assert.equal(subOk.host, "sam.techhubafrica.org");
  }
  assert.equal(validateSubdomainSlug("succession").ok, false);
  assert.equal(validateSubdomainSlug("admin").ok, false);

  // 2. Comprehensive custom domain validation & DNS record generation
  const subDomainCheck = validateCustomDomain("https://succession.ghipps.com/");
  assert.equal(subDomainCheck.ok, true);
  if (subDomainCheck.ok) {
    assert.equal(subDomainCheck.domain, "succession.ghipps.com");
    assert.equal(subDomainCheck.isApex, false);
    assert.equal(subDomainCheck.label, "succession");
  }
  const subRecords = buildDnsRecordsForDomain("succession.ghipps.com", "tok123");
  assert.equal(subRecords.some((r) => r.type === "CNAME" && r.host === "succession" && r.value === "succession.techhubafrica.org"), true);
  assert.equal(subRecords.some((r) => r.type === "TXT" && r.host === "_aegis-verify.succession" && r.value === "tha-verify=tok123"), true);

  const apexRecords = buildDnsRecordsForDomain("samsuccession.com", "tok999");
  assert.equal(apexRecords.some((r) => r.type === "A" && r.host === "@"), true);
  assert.equal(apexRecords.some((r) => r.type === "CNAME" && r.host === "www" && r.value === "succession.techhubafrica.org"), true);
  assert.equal(apexRecords.some((r) => r.type === "TXT" && r.host === "_aegis-verify" && r.value === "tha-verify=tok999"), true);

  // 3. Cross-department competency-based AI successor selection
  const snap = createSeed();
  const financeRole = snap.roles.find((r) => r.id === "cr-finance") ?? snap.roles[0];
  const otherUnit = snap.units.find((u) => u.id !== financeRole.unitId && u.kind === "branch") ?? snap.units[0];
  const crossDeptStar = {
    id: "p-cross-star",
    staffId: "MB-9901",
    firstName: "Abena",
    lastName: "CrossDept",
    email: "abena.cross@meridian.bank",
    title: "Operations Specialist",
    unitId: otherUnit.id,
    role: "supervisor" as const,
    hiredOn: "2022-01-10",
    status: "active" as const,
    potential: 3 as const,
    skills: (financeRole.requirements ?? []).map((r) => r.label),
    credentials: [],
  };
  snap.people.push(crossDeptStar);
  const compCheck = matchCompetenciesForRole(snap, financeRole, crossDeptStar);
  assert.ok(compCheck.matched.length > 0, "expected cross-department candidate skills to match role requirements");

  const aiMatches = matchSuccessor(snap, financeRole);
  const picked = aiMatches.find((m) => m.person.id === crossDeptStar.id);
  assert.ok(picked, "expected AI matchSuccessor to surface high-competency candidate from another department");
  assert.equal(picked.crossDepartment, true);

  const evaluated = evaluateSuccessionCandidates(snap, financeRole, { maxCandidates: 20 });
  const evalStar = evaluated.find((c) => c.person.id === crossDeptStar.id);
  assert.ok(evalStar, "expected evaluateSuccessionCandidates to evaluate cross-department candidate");
  assert.equal(evalStar.crossDepartment, true);
  assert.ok(evalStar.matchedCompetencies.length > 0);
});

test("gender-aware default portraits never mix male and female images and infer from names", () => {
  const maleSet = new Set<string>(MALE_PORTRAITS);
  const femaleSet = new Set<string>(FEMALE_PORTRAITS);

  // Pools must be non-empty and completely disjoint
  assert.ok(maleSet.size >= 6);
  assert.ok(femaleSet.size >= 6);
  for (const p of maleSet) {
    assert.equal(femaleSet.has(p), false, `portrait ${p} should not appear in both male and female pools`);
  }

  // Explicit gender always wins over name inference
  const maleExplicitForFemaleName = defaultPortraitFor("Ama Mensah", "male");
  assert.ok(maleExplicitForFemaleName && maleSet.has(maleExplicitForFemaleName), "explicit male must pick male portrait");

  const femaleExplicitForMaleName = defaultPortraitFor("Kwame Boateng", "female");
  assert.ok(femaleExplicitForMaleName && femaleSet.has(femaleExplicitForMaleName), "explicit female must pick female portrait");

  // Name-based inference for Ghanaian, African, Islamic, and international names
  for (const name of ["Kwame Mensah", "Samuel Owusu", "Kofi Annan", "Ibrahim Musa", "Mr. Alex Boateng", "Alhaji Sulemana"]) {
    assert.equal(inferSexFromName(name), "male", `expected male for ${name}`);
    const portrait = defaultPortraitFor(name);
    assert.ok(portrait && maleSet.has(portrait), `expected male portrait for ${name}, got ${portrait}`);
  }

  for (const name of ["Ama Asante", "Abena Osei", "Grace Adjei", "Fatima Bello", "Mrs. Nana Yeboah", "Hajia Mariama"]) {
    assert.equal(inferSexFromName(name), "female", `expected female for ${name}`);
    const portrait = defaultPortraitFor(name);
    assert.ok(portrait && femaleSet.has(portrait), `expected female portrait for ${name}, got ${portrait}`);
  }

  // Unisex / unknown names without explicit gender must NOT guess a wrong-gender photo
  for (const name of ["Taylor Morgan", "Jordan Mensah", "Xyzzy Qwerty", "Meridian Bank Admin"]) {
    assert.equal(inferSexFromName(name), undefined, `expected undefined for unisex/unknown name ${name}`);
    assert.equal(defaultPortraitFor(name), undefined, `expected neutral fallback (undefined) for ${name}`);
  }
});

test("outgoing email payloads and templates avoid spam triggers and preserve SPF/DMARC alignment", () => {
  // Public providers and managed relays must generate their own authentic Message-ID
  assert.equal(shouldLetProviderGenerateMessageId("smtp.gmail.com", "user@gmail.com"), true);
  assert.equal(shouldLetProviderGenerateMessageId("smtp.office365.com", "hr@company.org"), true);
  assert.equal(shouldLetProviderGenerateMessageId("smtp-relay.brevo.com", "hr@techhubafrica.org"), true);
  assert.equal(shouldLetProviderGenerateMessageId("mail.techhubafrica.org", "hr@techhubafrica.org"), false);

  // EHLO hostname is always a clean public FQDN (never localhost or raw IP)
  assert.equal(resolveEhloHostname("hr@techhubafrica.org", "mail.techhubafrica.org"), "techhubafrica.org");
  const gmailEhlo = resolveEhloHostname("user@gmail.com", "smtp.gmail.com");
  assert.ok(gmailEhlo.includes(".") && !gmailEhlo.includes("localhost") && !/^\d+\.\d+\.\d+\.\d+$/.test(gmailEhlo));

  // Gmail payload: omits forged @gmail.com Message-ID, omits duplicate Freemail Reply-To, aligns envelope.from
  const gmailMail = buildDeliverableMailPayload({
    fromName: "TechHub Africa",
    fromEmail: "team@gmail.com",
    to: ["doreen@techhubafrica.org"],
    replyTo: "team@gmail.com",
    subject: "Invitation to join TechHub Africa",
    text: "Hello Doreen, your account is ready.",
    html: "<p>Hello Doreen, your account is ready.</p>",
    smtpHost: "smtp.gmail.com",
  });
  assert.equal(gmailMail.payload.messageId, undefined);
  assert.equal(gmailMail.payload.replyTo, undefined);
  assert.deepEqual(gmailMail.payload.envelope, { from: "team@gmail.com", to: ["doreen@techhubafrica.org"] });
  assert.ok(gmailMail.payload.date instanceof Date);

  // Custom-domain SMTP payload: generates clean RFC 5322 UUID Message-ID on sender domain and preserves distinct Reply-To
  const domainMail = buildDeliverableMailPayload({
    fromName: "TechHub Africa",
    fromEmail: "noreply@techhubafrica.org",
    to: ["doreen@techhubafrica.org"],
    replyTo: "hr@techhubafrica.org",
    subject: "Invitation to join TechHub Africa",
    text: "",
    html: "<p>Hello Doreen</p>",
    smtpHost: "mail.techhubafrica.org",
  });
  assert.ok(typeof domainMail.payload.messageId === "string" && domainMail.payload.messageId.endsWith("@techhubafrica.org>"));
  assert.ok(typeof domainMail.payload.replyTo === "string" && domainMail.payload.replyTo.includes("hr@techhubafrica.org"));
  assert.equal(domainMail.payload.text, "Hello Doreen");

  // Templates use proper HTML5 doctype, lang="en", charset, preheader, and clean non-spam subjects
  const invite = buildInviteEmail({
    orgName: "TechHub Africa",
    inviteUrl: "https://succession.techhubafrica.org/join/abc123",
    roleLabel: "Employee",
    personName: "Doreen",
  });
  assert.equal(invite.subject, "Invitation to join TechHub Africa");
  assert.ok(invite.html.includes("<!DOCTYPE html>") && invite.html.includes('<html lang="en">') && invite.html.includes('charset="utf-8"'));
  assert.ok(invite.text.includes("Doreen") && invite.text.includes("https://succession.techhubafrica.org/join/abc123"));

  const reset = buildPasswordResetEmail({
    orgName: "TechHub Africa",
    recipientName: "Samuel",
    resetUrl: "https://succession.techhubafrica.org/reset-password/tok123",
  });
  assert.ok(reset.html.includes("<!DOCTYPE html>") && reset.text.includes("tok123"));

  const confirm = buildTestEmail({
    orgName: "TechHub Africa",
    scope: "institution",
    effectiveMode: "own",
    effectiveFrom: "hr@techhubafrica.org",
    effectiveReplyTo: "hr@techhubafrica.org",
  });
  assert.equal(/\brelay\b/i.test(confirm.subject), false);
  assert.equal(/\btest\b/i.test(confirm.subject), false);
  assert.ok(confirm.html.includes("<!DOCTYPE html>"));

  const composed = buildComposedEmailHtml({
    senderName: "TechHub Africa",
    subject: "Weekly update",
    bodyText: "Hello team,\n\nEverything is on track.",
  });
  assert.ok(composed.includes("<!DOCTYPE html>") && composed.includes('<html lang="en">'));
});

test("employee import never auto-links institution_admin accounts onto employee rows", () => {
  const snapshot = createCleanSnapshot();
  snapshot.units = [{ id: "u-root", parentId: null, name: "TechHub", kind: "organisation" }];
  snapshot.users.push({
    id: "usr-admin-1",
    username: "samfine",
    email: "admin@techhub.org",
    passwordHash: "hash",
    role: "institution_admin",
    displayName: "Samuel Admin",
    failedAttempts: 0,
    linkedOrgId: snapshot.tenant.id,
  });
  snapshot.users.push({
    id: "usr-pending-1",
    username: "doreen.direct",
    email: "doreen@techhub.org",
    passwordHash: "hash",
    role: "employee",
    displayName: "Doreen Direct",
    failedAttempts: 0,
    personalCategory: "employee",
    joinApprovalStatus: "pending",
    linkedOrgId: snapshot.tenant.id,
  });

  const importedAdminEmailRow = {
    id: "p-emp-admin-email",
    staffId: "EMP-1001",
    firstName: "Samuel",
    lastName: "Okyere",
    email: "admin@techhub.org",
    title: "Staff",
    unitId: "u-root",
    role: "employee" as const,
    hiredOn: "2026-01-01",
    status: "active" as "active" | "separated",
    potential: 2 as const,
    skills: [],
    credentials: [],
  };
  const importedPendingRow = {
    id: "p-emp-doreen",
    staffId: "EMP-1002",
    firstName: "Doreen",
    lastName: "Direct",
    email: "doreen@techhub.org",
    title: "Analyst",
    unitId: "u-root",
    role: "employee" as const,
    hiredOn: "2026-01-01",
    status: "active" as "active" | "separated",
    potential: 2 as const,
    skills: [],
    credentials: [],
  };
  snapshot.people.push(importedAdminEmailRow, importedPendingRow);

  const linked = autoLinkPersonalAccountsOnImport(
    snapshot,
    [importedAdminEmailRow, importedPendingRow],
    snapshot.tenant.id,
    "TechHub",
  );

  // Admin account must NOT be stolen/linked onto the imported employee record
  const adminUser = snapshot.users.find((u) => u.id === "usr-admin-1")!;
  assert.equal(adminUser.personId, undefined);
  assert.equal(linked.some((l) => l.user.id === "usr-admin-1"), false);

  // Pending personal employee IS linked and approved when HR explicitly imports their email
  const pendingUser = snapshot.users.find((u) => u.id === "usr-pending-1")!;
  assert.equal(pendingUser.personId, "p-emp-doreen");
  assert.equal(pendingUser.joinApprovalStatus, "approved");

  // Separating an employee row that shares the institution_admin's email must NEVER block the admin
  importedAdminEmailRow.status = "separated";
  adminUser.personId = importedAdminEmailRow.id;
  syncOrgRelationships(snapshot);
  assert.equal(adminUser.blocked, undefined);
  assert.equal(adminUser.personId, undefined);

  // Removed/blocked employees must have their personal sign-in portal link stripped and unreachable
  pendingUser.portalCode = portalCodeFor(pendingUser.username, { orgName: "TechHub", displayName: pendingUser.displayName });
  const oldCode = pendingUser.portalCode;
  pendingUser.blocked = true;
  pendingUser.blockedReason = "Removed from the institution";
  const refreshedUsers = withPortalCodes(snapshot.users, "TechHub");
  const refreshedRemoved = refreshedUsers.find((u) => u.id === "usr-pending-1")!;
  assert.equal(refreshedRemoved.portalCode, undefined);
  snapshot.users = refreshedUsers;
  assert.equal(findPortalProfile(snapshot, oldCode), null);
});

test("multi-tenant organisation isolation preserves orgId in sessions and isolates platformOrgs and users per organisation", () => {
  const token = encodeSession({
    id: "u-org-2",
    username: "events",
    displayName: "TechHubAfrica Admin",
    role: "institution_admin",
    orgId: "org-techhub",
    loginOrigin: "/login",
  });
  const decoded = decodeSession(token);
  assert.equal(decoded?.orgId, "org-techhub");

  const snap = createSeed();
  snap.platformOrgs.push({
    id: "org-techhub",
    name: "TechHubAfrica LLC",
    industry: "Technology",
    type: "Company",
    country: "Ghana",
    plan: "standard",
    status: "active",
    seats: 25,
    usedSeats: 1,
    renewsOn: "2027-12-29",
    contact: "events@techhubafrica.org",
    locations: ["Accra"],
    units: [{ id: "org-techhub-root", parentId: null, name: "TechHubAfrica LLC", kind: "organisation", headcount: 25, lead: "Admin" }],
    members: [],
  });
  snap.users.push({
    id: "u-org-2",
    username: "events",
    email: "events@techhubafrica.org",
    passwordHash: "hash",
    role: "institution_admin",
    linkedOrgId: "org-techhub",
    displayName: "TechHubAfrica Admin",
    failedAttempts: 0,
  });

  const scoped = sanitizeSnapshotForClient(snap, {
    id: "u-org-2",
    username: "events",
    displayName: "TechHubAfrica Admin",
    role: "institution_admin",
    orgId: "org-techhub",
  });
  // Secondary org user sees ONLY their own organisation in platformOrgs (never Meridian Bank)
  assert.deepEqual(scoped.platformOrgs.map((o) => o.id), ["org-techhub"]);
  assert.equal(scoped.platformOrgs[0].name, "TechHubAfrica LLC");
  // Secondary org user sees ONLY their own organisation's users (never Meridian Bank's staff)
  assert.deepEqual(scoped.users.map((u) => u.id), ["u-org-2"]);

  // Re-adding a previously separated employee with the exact same email/staffId must NEVER flag emailConflict or append suffixes
  const sepSnap = createSeed();
  sepSnap.people[0].status = "separated";
  const reAddCheck = compareEmployeeAgainstDirectory(
    {
      staffId: sepSnap.people[0].staffId,
      firstName: sepSnap.people[0].firstName,
      lastName: sepSnap.people[0].lastName,
      email: sepSnap.people[0].email,
      title: sepSnap.people[0].title,
      unitId: sepSnap.people[0].unitId,
    },
    sepSnap.people,
    sepSnap.units,
  );
  assert.equal(reAddCheck.matched, false);
  assert.equal(reAddCheck.emailConflict, false);
  assert.equal(reAddCheck.staffIdConflict, false);
});

test("yearly organisation history switcher separates activities, hires, and removed employees by year", () => {
  assert.equal(extractYear("2025-07-14T10:00:00.000Z"), 2025);
  assert.equal(extractYear("FY2024"), 2024);
  assert.equal(extractYear("2023-Q3"), 2023);
  assert.equal(extractYear(2026), 2026);

  const snap = createSeed();
  snap.tenant.settings = {
    ...(snap.tenant.settings ?? {
      type: "Organisation",
      industry: "Banking",
      contactEmail: "hr@meridianbank.org",
      contactPhone: "",
      locations: ["Accra"],
      financialYearStart: "01-01",
      planningPeriod: "FY2026",
      approvalOwner: "executive",
      retentionYears: 7,
      assessmentMethod: "Evidence-based",
    }),
    exitRecords: [
      {
        id: "exit-2025-1",
        personId: "p-old-1",
        staffId: "MB-901",
        name: "Yaw Boateng",
        email: "yaw@meridianbank.org",
        title: "Branch Teller",
        unitName: "Accra Branch",
        role: "employee",
        hiredOn: "2022-03-01",
        removedAt: "2025-06-18T11:30:00.000Z",
        year: 2025,
        removedBy: "Akosua Mensah",
        reason: "Termination / Dismissal — Policy breach",
      },
      {
        id: "exit-2026-1",
        personId: "p-old-2",
        staffId: "MB-902",
        name: "Kofi Asante",
        email: "kofi@meridianbank.org",
        title: "Operations Clerk",
        unitName: "Operations",
        role: "employee",
        hiredOn: "2023-05-10",
        removedAt: "2026-02-11T09:15:00.000Z",
        year: 2026,
        removedBy: "Akosua Mensah",
        reason: "Resignation",
      },
    ],
  };

  // Legacy audit entry without a structured exitRecord should also be recovered into 2024 exits
  snap.audit.push({
    id: "aud-legacy-2024",
    at: "2024-09-20T14:00:00.000Z",
    actor: "Akosua Mensah",
    action: "PERSON_REMOVED",
    entity: "person:p-legacy-2024",
    after: "legacy@meridianbank.org",
    hash: "h1",
    prevHash: "h0",
  });

  const hrUser = { id: "user-p-akosua", username: "akosua", role: "hr" as const, personId: "p-akosua", displayName: "Akosua Mensah" };
  const years = getAvailableYears(snap, 2026);
  assert.ok(years.includes(2026));
  assert.ok(years.includes(2025));
  assert.ok(years.includes(2024));
  assert.ok(years[0] === 2026);

  const allExits = collectExitRecords(snap);
  assert.equal(allExits.length, 3);

  const summary2025 = buildYearlyOrgSummary(snap, hrUser, 2025, 2026);
  assert.equal(summary2025.isHistorical, true);
  assert.equal(summary2025.exitsInYear.length, 1);
  assert.equal(summary2025.exitsInYear[0].name, "Yaw Boateng");
  assert.equal(summary2025.monthly[5].exits, 1); // June (index 5)

  const summary2024 = buildYearlyOrgSummary(snap, hrUser, 2024, 2026);
  assert.equal(summary2024.exitsInYear.length, 1);
  assert.equal(summary2024.exitsInYear[0].email, "legacy@meridianbank.org");

  const summaryAll = buildYearlyOrgSummary(snap, hrUser, "all", 2026);
  assert.equal(summaryAll.exitsInYear.length, 3);
  assert.equal(summaryAll.isHistorical, false);
});
