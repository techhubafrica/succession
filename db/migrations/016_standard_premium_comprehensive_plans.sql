-- Migration 016: Migrate plans to Standard, Premium, and Comprehensive tiers with domain entitlements
-- Non-destructive & idempotent

-- 1. Migrate organization plans
UPDATE organizations SET plan = 'standard' WHERE lower(plan) IN ('trial', 'starter');
UPDATE organizations SET plan = 'premium' WHERE lower(plan) = 'growth';
UPDATE organizations SET plan = 'comprehensive' WHERE lower(plan) = 'enterprise';

-- 2. Migrate historical payment transaction plan IDs
UPDATE payment_transactions SET plan_id = 'standard', plan_name = 'Standard' WHERE lower(plan_id) IN ('trial', 'starter');
UPDATE payment_transactions SET plan_id = 'premium', plan_name = 'Premium' WHERE lower(plan_id) = 'growth';
UPDATE payment_transactions SET plan_id = 'comprehensive', plan_name = 'Comprehensive' WHERE lower(plan_id) = 'enterprise';

-- 3. Remove obsolete built-in plan IDs from subscription_plans and upsert Standard / Premium / Comprehensive
DELETE FROM subscription_plans WHERE id IN ('trial', 'starter', 'growth', 'enterprise');

INSERT INTO subscription_plans (
  id, name, tagline, badge, monthly_price, annual_price, currency, seats, featured, cta_label, features, entitlements, sort_order, updated_at
) VALUES
(
  'standard',
  'Standard',
  'Essential succession planning, directory, leave routing, and company setup hosted on succession.techhubafrica.org.',
  'Standard',
  0,
  0,
  'GHS',
  50,
  FALSE,
  'Start Standard',
  '["Hosted on succession.techhubafrica.org","Up to 50 staff seats included","Organization structure, employees & leave workflows","Company Setup (brand colours, logo & terminology)","Analytics & CSV / Excel (.xlsx) exports"]'::jsonb,
  '["core_workspace","leave_management","brand_studio","analytics_reports"]'::jsonb,
  0,
  NOW()::text
),
(
  'premium',
  'Premium',
  'For growing institutions needing a branded subdomain under techhubafrica.org (e.g. sam.techhubafrica.org) plus full succession & performance.',
  'Most Popular',
  450,
  4500,
  'GHS',
  250,
  TRUE,
  'Subscribe to Premium',
  '["Custom subdomain on techhubafrica.org (e.g. sam.techhubafrica.org)","Up to 250 staff seats across branches & regions","Full Succession Planning & Cross-Department AI Selector","Performance, Assessments, Development & Career Progression","Institution Email (SMTP & Quick Gmail) + Messaging","Everything in Standard included"]'::jsonb,
  '["core_workspace","leave_management","performance_okrs","succession_ai","development_career","brand_studio","custom_subdomain","messaging_invites","institution_email","analytics_reports"]'::jsonb,
  1,
  NOW()::text
),
(
  'comprehensive',
  'Comprehensive',
  'Full white-label suite where organisations connect their own custom domain (e.g. samsuccession.com) fully managed by TechHubAfrica.',
  'White Label',
  1250,
  12500,
  'GHS',
  1000,
  FALSE,
  'Subscribe to Comprehensive',
  '["White Labelling & Custom Domain DNS (e.g. samsuccession.com or succession.yourcompany.com)","TechHubAfrica managed hosting, DNS verification & SSL","Up to 1,000+ staff seats & multi-country tree","Aegis AI Assistant & AutoPilot Inbox unlocked","Governance, Security & hash-chained Audit Logs","All modules & capabilities unlocked"]'::jsonb,
  '["core_workspace","leave_management","performance_okrs","succession_ai","development_career","ai_autopilot","brand_studio","custom_subdomain","white_label_domain","messaging_invites","institution_email","analytics_reports","governance_audit"]'::jsonb,
  2,
  NOW()::text
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  badge = EXCLUDED.badge,
  seats = EXCLUDED.seats,
  featured = EXCLUDED.featured,
  cta_label = EXCLUDED.cta_label,
  features = EXCLUDED.features,
  entitlements = EXCLUDED.entitlements,
  sort_order = EXCLUDED.sort_order,
  updated_at = EXCLUDED.updated_at;

-- 4. Sync payment_configs.plans_json with subscription_plans
UPDATE payment_configs
SET plans_json = (
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sp.id,
        'name', sp.name,
        'tagline', sp.tagline,
        'badge', sp.badge,
        'monthlyPrice', sp.monthly_price,
        'annualPrice', sp.annual_price,
        'currency', sp.currency,
        'seats', sp.seats,
        'featured', sp.featured,
        'ctaLabel', sp.cta_label,
        'features', sp.features,
        'entitlements', sp.entitlements
      )
      ORDER BY sp.sort_order ASC, sp.id ASC
    ),
    '[]'::jsonb
  )
  FROM subscription_plans sp
),
updated_at = NOW()::text
WHERE id = 'default';
