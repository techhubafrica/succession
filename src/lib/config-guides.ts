import type { MailEncryption, MailProviderId } from "./mail-types";

export type MailGuideCategory = "domain" | "free";

export type MailSetupGuide = {
  id: string;
  category: MailGuideCategory;
  name: string;
  badge: string;
  subtitle: string;
  providerId: MailProviderId;
  smtpHost: string;
  smtpPort: number;
  smtpEncryption: MailEncryption;
  imapHost: string;
  imapPort: number;
  imapEncryption: MailEncryption;
  usernameHint: string;
  passwordHint: string;
  portalLabel: string;
  portalUrl: string;
  steps: string[];
  dnsTip?: string;
  troubleshooting: string;
};

export const MAIL_SETUP_GUIDES: MailSetupGuide[] = [
  /* ==================== OWN DOMAIN / COMPANY EMAIL ==================== */
  {
    id: "godaddy-m365",
    category: "domain",
    name: "GoDaddy (Microsoft 365 Email)",
    badge: "Own Domain",
    subtitle: "Domains purchased on GoDaddy with Microsoft 365 / Professional Email",
    providerId: "microsoft",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full email address (e.g., hr@yourcompany.com)",
    passwordHint: "Your GoDaddy Email password (or Microsoft App Password if 2FA is enabled)",
    portalLabel: "Open GoDaddy Email & Office Dashboard",
    portalUrl: "https://productivity.godaddy.com/",
    steps: [
      "Sign in to GoDaddy → My Products → Email & Office → click Manage next to your email plan.",
      "Click Manage next to the mailbox you want to connect (for example info@yourcompany.com).",
      "Under Advanced Settings, toggle SMTP Authentication ON and save (allow 5–15 minutes to propagate).",
      "If Multi-Factor Authentication (MFA) is enabled on your account, open mysignins.microsoft.com/security-info → Add sign-in method → App password and copy the generated password.",
      "Click 'Apply GoDaddy (M365) Settings' below, enter your full domain email as SMTP Username, paste your password/App Password, and click Check and Connect.",
    ],
    dnsTip: "GoDaddy automatically sets MX and SPF (v=spf1 include:spf.protection.outlook.com -all) for Microsoft 365. Check DNS Records below to confirm SPF, DMARC, and MX are green.",
    troubleshooting: "If you see '535 Authentication unsuccessful', verify SMTP AUTH is toggled ON in GoDaddy Email & Office → Manage → Advanced Settings, and disable Security Defaults or use an App Password.",
  },
  {
    id: "godaddy-cpanel",
    category: "domain",
    name: "GoDaddy (cPanel / Workspace Email)",
    badge: "Own Domain",
    subtitle: "GoDaddy Web Hosting (cPanel) or legacy GoDaddy Workspace Email",
    providerId: "webmail",
    smtpHost: "smtpout.secureserver.net",
    smtpPort: 465,
    smtpEncryption: "ssl",
    imapHost: "imap.secureserver.net",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full mailbox email (e.g., admin@yourcompany.com)",
    passwordHint: "Mailbox password created in GoDaddy cPanel / Workspace",
    portalLabel: "Open GoDaddy My Products",
    portalUrl: "https://product.godaddy.com/",
    steps: [
      "Sign in to GoDaddy → My Products → Web Hosting → click Manage → cPanel Admin.",
      "In cPanel, open Email → Email Accounts and locate your mailbox (or click + Create to make one).",
      "Click Connect Devices next to your email account and scroll to Mail Client Manual Settings.",
      "Copy the Outgoing Server (usually mail.yourdomain.com on port 465 SSL/TLS, or smtpout.secureserver.net on port 465 SSL for Workspace Email) and Incoming IMAP Server (port 993 SSL).",
      "Enter your full email address and mailbox password below, then click Check and Connect.",
    ],
    dnsTip: "In GoDaddy DNS Management, ensure an MX record points to mail.yourdomain.com (or secureserver.net) and add TXT SPF record: v=spf1 mx a include:secureserver.net ~all.",
    troubleshooting: "If smtpout.secureserver.net refuses connections on cPanel hosting, replace SMTP Host with mail.yourdomain.com (replacing yourdomain.com with your actual domain) on port 465 SSL.",
  },
  {
    id: "namecheap-private",
    category: "domain",
    name: "Namecheap (Private Email)",
    badge: "Own Domain",
    subtitle: "Namecheap Private Email / Business Email hosted on Namecheap",
    providerId: "webmail",
    smtpHost: "mail.privateemail.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "mail.privateemail.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full Private Email address (e.g., info@yourdomain.com)",
    passwordHint: "Your Namecheap Private Email mailbox password",
    portalLabel: "Open Namecheap Private Email",
    portalUrl: "https://ap.www.namecheap.com/domains/privateemail/",
    steps: [
      "Log in to your Namecheap Dashboard → click Private Email in the left sidebar → click Manage next to your subscription.",
      "Create or confirm your mailbox under Mailboxes (for example hr@yourdomain.com) and note its password.",
      "Verify your domain's DNS in Namecheap Domain List → Manage → Advanced DNS → Mail Settings is set to Private Email (this auto-configures MX & SPF).",
      "Click 'Apply Namecheap Private Email' below to fill mail.privateemail.com (SMTP port 587 STARTTLS, IMAP port 993 SSL).",
      "Enter your full email address as SMTP Username and your mailbox password, then click Check and Connect.",
    ],
    dnsTip: "Namecheap Private Email requires TXT SPF: v=spf1 include:spf.privateemail.com ~all and MX records mx1.privateemail.com / mx2.privateemail.com.",
    troubleshooting: "If port 587 STARTTLS times out, switch Security to SSL/TLS (port 465) with the same host mail.privateemail.com.",
  },
  {
    id: "namecheap-cpanel",
    category: "domain",
    name: "cPanel / Namecheap / Hostinger / Bluehost",
    badge: "Own Domain",
    subtitle: "Any cPanel, Plesk, DirectAdmin, Hostinger, Bluehost, or SiteGround domain email",
    providerId: "webmail",
    smtpHost: "",
    smtpPort: 465,
    smtpEncryption: "ssl",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full email address (e.g., hr@yourdomain.com)",
    passwordHint: "The password set for that email account in cPanel / hPanel",
    portalLabel: "cPanel Email Setup Reference",
    portalUrl: "https://docs.cpanel.net/cpanel/email/email-accounts/",
    steps: [
      "Log in to your hosting control panel (cPanel, Plesk, or Hostinger hPanel).",
      "Open Email → Email Accounts. Create a mailbox (e.g., info@yourdomain.com) if you don't have one yet.",
      "Click Connect Devices (in cPanel) or Configure Email Client (in Hostinger) to view your exact server hostname.",
      "Copy the Outgoing SMTP Server (typically mail.yourdomain.com, or smtp.hostinger.com for Hostinger) and Port (465 for SSL/TLS or 587 for STARTTLS).",
      "Enter your full email address as SMTP Username and your mailbox password below, then click Check and Connect.",
    ],
    dnsTip: "In cPanel → Email Deliverability, click Manage next to your domain and install the suggested SPF and DKIM TXT records to prevent spam folder delivery.",
    troubleshooting: "Always use the full email address (including @yourdomain.com) as the SMTP Username — never just the prefix before @.",
  },
  {
    id: "google-workspace",
    category: "domain",
    name: "Google Workspace (Custom Domain)",
    badge: "Own Domain",
    subtitle: "Business Gmail on your own domain (e.g., hr@yourcompany.com)",
    providerId: "google",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Your full Workspace email (e.g., info@yourcompany.com)",
    passwordHint: "16-character Google App Password (NOT your regular Workspace login password)",
    portalLabel: "Create Google App Password",
    portalUrl: "https://myaccount.google.com/apppasswords",
    steps: [
      "In Google Admin Console (admin.google.com → Security → 2-Step Verification), confirm users are allowed to turn on 2-Step Verification.",
      "Sign in to the mailbox at myaccount.google.com/security and turn ON 2-Step Verification.",
      "Open myaccount.google.com/apppasswords, type 'Aegis Mail' as the app name, click Create, and copy the 16-character code.",
      "In Gmail web settings (Settings → See all settings → Forwarding and POP/IMAP), make sure IMAP access is enabled so replies sync into Received Emails.",
      "Click 'Apply Google Workspace Settings' below, enter your full domain email and paste the 16-character App Password, then click Check and Connect.",
    ],
    dnsTip: "Add SPF TXT record v=spf1 include:_spf.google.com ~all at your registrar (GoDaddy/Namecheap/Cloudflare) and turn on DKIM signing in Google Admin → Apps → Gmail → Authenticate email.",
    troubleshooting: "If 'App passwords' is missing in Google Security, verify 2-Step Verification is fully active and that your Workspace admin has not disabled Less Secure / App Passwords.",
  },
  {
    id: "microsoft-365",
    category: "domain",
    name: "Microsoft 365 / Exchange Online",
    badge: "Own Domain",
    subtitle: "Direct Microsoft 365 Business / Enterprise custom domain mailboxes",
    providerId: "microsoft",
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Your M365 email (e.g., hr@yourcompany.com)",
    passwordHint: "Mailbox password or Microsoft App Password (if MFA is enforced)",
    portalLabel: "Open Microsoft 365 Admin Center",
    portalUrl: "https://admin.microsoft.com/Adminportal/Home#/users",
    steps: [
      "Open Microsoft 365 Admin Center (admin.microsoft.com) → Users → Active users → click the mailbox user.",
      "Open the Mail tab → click Manage email apps → check Authenticated SMTP and IMAP → click Save changes.",
      "If MFA is enabled, sign into mysignins.microsoft.com/security-info as that user → Add sign-in method → App password → copy the password.",
      "Click 'Apply Microsoft 365 Settings' below, enter your full email and password/App Password, then click Check and Connect.",
    ],
    dnsTip: "Ensure SPF TXT record v=spf1 include:spf.protection.outlook.com -all is published and DKIM is enabled in Microsoft Defender → Email authentication.",
    troubleshooting: "If Microsoft returns 'SmtpClientAuthentication is disabled for the Tenant', enable Authenticated SMTP both at tenant level (Exchange Admin Center) and per-mailbox.",
  },
  {
    id: "zoho-mail",
    category: "domain",
    name: "Zoho Mail (Custom Domain)",
    badge: "Own Domain",
    subtitle: "Zoho Mail hosted on your custom domain (free or paid business plans)",
    providerId: "zoho",
    smtpHost: "smtp.zoho.com",
    smtpPort: 465,
    smtpEncryption: "ssl",
    imapHost: "imap.zoho.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full Zoho domain email (e.g., hr@yourcompany.com)",
    passwordHint: "Zoho App-Specific Password (required when 2FA is active)",
    portalLabel: "Open Zoho Account Security",
    portalUrl: "https://accounts.zoho.com/home#security/security_pwd",
    steps: [
      "Log in to Zoho Mail → Settings (gear icon) → Mail Accounts → select your mailbox → enable IMAP Access and SMTP Access.",
      "Open Zoho Accounts → Security → App Passwords → click Generate New Password → name it 'Aegis Mail' and copy it.",
      "Note your Zoho region: use smtp.zoho.com (US/Global), smtp.zoho.eu (Europe), smtp.zoho.in (India), or smtp.zoho.com.au (Australia).",
      "Click 'Apply Zoho Mail Settings' below, adjust the regional host if needed, enter your email + App Password, and click Check and Connect.",
    ],
    dnsTip: "Publish Zoho's SPF TXT record (v=spf1 include:zoho.com ~all) and DKIM record from Zoho Mail Admin Console → Domains → Email Configuration.",
    troubleshooting: "If you get '553 Relaying disallowed', confirm your 'Institution Email (Sent-from)' matches the exact Zoho mailbox username or a verified Zoho alias.",
  },
  {
    id: "transactional-relay",
    category: "domain",
    name: "Brevo / Mailgun / Amazon SES / SendGrid",
    badge: "High-Volume Relay",
    subtitle: "Dedicated transactional SMTP relays for high deliverability on your own domain",
    providerId: "brevo",
    smtpHost: "smtp-relay.brevo.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Provider SMTP login (Brevo login email, Mailgun postmaster@, SES IAM SMTP user, or 'apikey' for SendGrid)",
    passwordHint: "Generated SMTP Key / API Secret from your relay dashboard",
    portalLabel: "Open Brevo SMTP & API",
    portalUrl: "https://app.brevo.com/settings/keys/smtp",
    steps: [
      "Create an account with your chosen relay (Brevo: SMTP & API → SMTP Keys; Mailgun: Sending → Domain Settings → SMTP; SendGrid: Settings → API Keys; AWS SES: SMTP Settings → Create SMTP credentials).",
      "Add and verify your sending domain inside the provider by copying their SPF and DKIM DNS records into your domain registrar (GoDaddy, Namecheap, Cloudflare).",
      "Copy the SMTP Server (Brevo: smtp-relay.brevo.com, Mailgun: smtp.mailgun.org, SendGrid: smtp.sendgrid.net, SES: email-smtp.<region>.amazonaws.com), Port 587 (STARTTLS), SMTP Username, and SMTP Password/Key.",
      "To also sync incoming replies into Aegis Received Emails, click 'Customize IMAP' below and enter your domain mailbox's IMAP host (e.g., mail.yourdomain.com:993).",
    ],
    dnsTip: "Verify both SPF and DKIM inside your relay provider before switching live — unverified domains are rejected or routed to spam.",
    troubleshooting: "Send-only relays (Brevo/Mailgun/SendGrid/SES) do not host an inbox; configure your regular mailbox IMAP host under 'Customize IMAP' if you want reply syncing.",
  },

  /* ==================== FREE / PERSONAL EMAIL (NO DOMAIN NEEDED) ==================== */
  {
    id: "free-gmail",
    category: "free",
    name: "Gmail (@gmail.com)",
    badge: "No Domain Needed",
    subtitle: "Fastest setup if you don't own a domain — sending & reply inbox both work automatically",
    providerId: "google",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Your full Gmail address (e.g., yourcompany@gmail.com)",
    passwordHint: "16-character Google App Password (NOT your regular Gmail password)",
    portalLabel: "Create Google App Password",
    portalUrl: "https://myaccount.google.com/apppasswords",
    steps: [
      "Open myaccount.google.com/security and make sure 2-Step Verification is turned ON (Google requires it for App Passwords).",
      "Open myaccount.google.com/apppasswords, enter 'Aegis Mail' as the app name, click Create, and copy the 16-character password shown in the yellow box.",
      "In Gmail web (Settings → See all settings → Forwarding and POP/IMAP), confirm IMAP is enabled so replies sync into Received Emails.",
      "Click 'Apply Gmail Settings' (or switch to Quick Gmail Setup above), enter your Gmail address and paste the 16-character App Password (spaces are stripped automatically), then click Check and Connect.",
    ],
    troubleshooting: "Never enter your normal Gmail password — Google blocks regular passwords with '535 Username and Password not accepted'. Always use the 16-character App Password.",
  },
  {
    id: "free-outlook",
    category: "free",
    name: "Outlook / Hotmail / Live",
    badge: "No Domain Needed",
    subtitle: "Free personal @outlook.com, @hotmail.com, or @live.com Microsoft mailboxes",
    providerId: "microsoft",
    smtpHost: "smtp-mail.outlook.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full Outlook/Hotmail address (e.g., yourteam@outlook.com)",
    passwordHint: "Microsoft App Password (from account.microsoft.com/security)",
    portalLabel: "Open Microsoft Account Security",
    portalUrl: "https://account.microsoft.com/security",
    steps: [
      "Sign in to account.microsoft.com/security → Advanced security options → turn ON Two-step verification.",
      "Scroll to App passwords → click Create a new app password → copy the generated password.",
      "In Outlook.com web settings (Settings → Mail → Sync email), ensure POP and IMAP access is turned ON.",
      "Click 'Apply Outlook Settings' below (smtp-mail.outlook.com:587 STARTTLS, IMAP outlook.office365.com:993 SSL), enter your full email and App Password, and click Check and Connect.",
    ],
    troubleshooting: "Microsoft phased out basic passwords on personal Outlook accounts; if Outlook rejects SMTP AUTH even with an App Password, consider using Gmail App Password or a free Zoho/Brevo relay.",
  },
  {
    id: "free-yahoo",
    category: "free",
    name: "Yahoo Mail (@yahoo.com)",
    badge: "No Domain Needed",
    subtitle: "Free personal @yahoo.com or @ymail.com mailboxes",
    providerId: "webmail",
    smtpHost: "smtp.mail.yahoo.com",
    smtpPort: 465,
    smtpEncryption: "ssl",
    imapHost: "imap.mail.yahoo.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Full Yahoo email address (e.g., yourteam@yahoo.com)",
    passwordHint: "Yahoo Generated App Password (NOT your regular Yahoo login password)",
    portalLabel: "Open Yahoo Account Security",
    portalUrl: "https://login.yahoo.com/myaccount/security/",
    steps: [
      "Sign in to login.yahoo.com/myaccount/security and enable 2-Step Verification.",
      "Under External connections / App password, click Generate app password → enter 'Aegis Mail' → click Generate password.",
      "Copy the 16-character Yahoo App Password displayed on screen.",
      "Click 'Apply Yahoo Mail Settings' below (smtp.mail.yahoo.com:465 SSL, imap.mail.yahoo.com:993 SSL), enter your full Yahoo email and the App Password, then click Check and Connect.",
    ],
    troubleshooting: "Make sure your 'Institution Email (Sent-from)' is set to your exact @yahoo.com address; Yahoo rejects messages whose From header does not match the authenticated account.",
  },
  {
    id: "free-icloud",
    category: "free",
    name: "iCloud Mail (@icloud.com)",
    badge: "No Domain Needed",
    subtitle: "Apple @icloud.com or @me.com mailboxes with App-Specific Passwords",
    providerId: "webmail",
    smtpHost: "smtp.mail.me.com",
    smtpPort: 587,
    smtpEncryption: "tls",
    imapHost: "imap.mail.me.com",
    imapPort: 993,
    imapEncryption: "ssl",
    usernameHint: "Your full @icloud.com email address",
    passwordHint: "Apple App-Specific Password (xxxx-xxxx-xxxx-xxxx)",
    portalLabel: "Open Apple Account Security",
    portalUrl: "https://account.apple.com/account/manage",
    steps: [
      "Sign in to account.apple.com (ensure Two-Factor Authentication is turned ON for your Apple Account).",
      "Open Sign-In and Security → click App-Specific Passwords → click + (Generate an app-specific password).",
      "Label it 'Aegis Mail', confirm your Apple password, and copy the generated code (e.g., abcd-efgh-ijkl-mnop).",
      "Click 'Apply iCloud Settings' below (smtp.mail.me.com:587 STARTTLS, imap.mail.me.com:993 SSL), enter your @icloud.com email and the App-Specific Password, and click Check and Connect.",
    ],
    troubleshooting: "iCloud requires your full @icloud.com address as the SMTP Username and strictly enforces STARTTLS on port 587.",
  },
];

export type PaymentGatewayGuide = {
  id: "rushpay" | "paystack" | "stripe" | "paypal" | "flutterwave";
  name: string;
  portalLabel: string;
  portalUrl: string;
  credentialsNeeded: string[];
  steps: string[];
  webhookEvents: string;
  securityNote: string;
};

export const PAYMENT_GATEWAY_GUIDES: Record<PaymentGatewayGuide["id"], PaymentGatewayGuide> = {
  rushpay: {
    id: "rushpay",
    name: "RushPay",
    portalLabel: "Open RushPay Merchant Dashboard",
    portalUrl: "https://rushpay.cash/",
    credentialsNeeded: [
      "Core API Base URL (default: https://core.rushpay.cash)",
      "Merchant API Key (rp_test_... for Sandbox or rp_... for Live)",
      "Webhook Signing Secret (whsec_...) for HMAC-SHA256 verification",
    ],
    steps: [
      "Sign in to your RushPay Merchant Dashboard and complete business KYC verification for Live mode (or stay in Sandbox to test).",
      "Go to Developers → API Keys and copy your Merchant API Key (starts with rp_test_ in Sandbox or rp_ in Live).",
      "Go to Developers → Webhooks → Add Webhook Endpoint and paste the Aegis RushPay Webhook URL shown below.",
      "Copy the generated Webhook Signing Secret (whsec_...) and paste both keys here, then click Test RushPay Connection before saving.",
    ],
    webhookEvents: "payment.completed, payment.failed",
    securityNote: "Keys are encrypted at rest with AES-256-GCM and webhook signatures are verified using constant-time HMAC-SHA256.",
  },
  paystack: {
    id: "paystack",
    name: "Paystack",
    portalLabel: "Open Paystack API Keys & Webhooks",
    portalUrl: "https://dashboard.paystack.com/#/settings/developers",
    credentialsNeeded: [
      "Public Key (pk_test_... or pk_live_...)",
      "Secret Key (sk_test_... or sk_live_...)",
      "Webhook URL pasted into Paystack Developer Settings",
    ],
    steps: [
      "Sign in to dashboard.paystack.com → click Settings in the left menu → open the API Keys & Webhooks tab.",
      "Choose either Test keys (for testing) or Live keys (after business compliance is approved).",
      "Copy your Public Key (pk_...) and Secret Key (sk_...) and paste them into the fields below.",
      "Copy the Aegis Paystack Webhook URL below and paste it into Paystack's Live/Test Webhook URL box, then save changes in Paystack.",
      "Click Test Paystack Connection to confirm credentials, then save your gateway settings.",
    ],
    webhookEvents: "charge.success (verified with x-paystack-signature HMAC-SHA512)",
    securityNote: "Paystack signs webhooks with your Secret Key (HMAC-SHA512). Never share or commit your sk_live_ key.",
  },
  stripe: {
    id: "stripe",
    name: "Stripe",
    portalLabel: "Open Stripe Developers → API Keys",
    portalUrl: "https://dashboard.stripe.com/apikeys",
    credentialsNeeded: [
      "Publishable Key (pk_test_... or pk_live_...)",
      "Secret Key (sk_test_... or sk_live_...)",
      "Webhook Signing Secret (whsec_...)",
    ],
    steps: [
      "Sign in to dashboard.stripe.com (toggle Test mode ON for testing, or OFF for live billing).",
      "Go to Developers → API keys → copy your Publishable key (pk_...) and reveal/copy your Secret key (sk_...).",
      "Go to Developers → Webhooks → click + Add destination / Add endpoint → paste the Aegis Stripe Webhook URL below.",
      "Select events: checkout.session.completed and payment_intent.succeeded → save the endpoint → click Reveal under Signing secret (whsec_...).",
      "Paste all three values below, click Test Stripe Connection, and save.",
    ],
    webhookEvents: "checkout.session.completed, payment_intent.succeeded",
    securityNote: "Stripe webhook verification validates timestamps (±5 min replay guard) and supports key-rotation multiple v1 signatures.",
  },
  paypal: {
    id: "paypal",
    name: "PayPal",
    portalLabel: "Open PayPal Developer Apps & Credentials",
    portalUrl: "https://developer.paypal.com/dashboard/applications/live",
    credentialsNeeded: [
      "Client ID (from PayPal REST App)",
      "Client Secret (from PayPal REST App)",
      "Mode matching your app (Sandbox vs Live)",
    ],
    steps: [
      "Sign in to developer.paypal.com → open Apps & Credentials → switch the toggle to Sandbox (testing) or Live (production).",
      "Click Create App (or select an existing Merchant app), name it 'Aegis Subscriptions', and open it.",
      "Copy the Client ID and click Show to copy the Secret key.",
      "Scroll to Webhooks → click Add Webhook → paste the Aegis PayPal Webhook URL below and subscribe to CHECKOUT.ORDER.APPROVED and PAYMENT.CAPTURE.COMPLETED.",
      "Paste Client ID & Secret below, click Test PayPal Connection, and save.",
    ],
    webhookEvents: "CHECKOUT.ORDER.APPROVED, PAYMENT.CAPTURE.COMPLETED",
    securityNote: "Aegis exchanges Client ID/Secret over OAuth2 directly with PayPal's official API and verifies order capture server-side before activating plans.",
  },
  flutterwave: {
    id: "flutterwave",
    name: "Flutterwave",
    portalLabel: "Open Flutterwave API Settings",
    portalUrl: "https://app.flutterwave.com/dashboard/settings/apis/live",
    credentialsNeeded: [
      "Public Key (FLWPUBK-...)",
      "Secret Key (FLWSECK-...)",
      "Webhook Secret Hash (custom strong string matching Flutterwave Webhooks)",
    ],
    steps: [
      "Sign in to app.flutterwave.com → Settings → API Keys (switch Test Mode on/off in the sidebar to match your mode).",
      "Copy your Public Key (FLWPUBK-...) and Secret Key (FLWSECK-...).",
      "Go to Settings → Webhooks → paste the Aegis Flutterwave Webhook URL below.",
      "Enter a strong custom Secret Hash in Flutterwave Webhooks (e.g., a 32-char random string), save in Flutterwave, and paste that exact same Secret Hash below.",
      "Click Test Flutterwave Connection to verify your credentials, then save.",
    ],
    webhookEvents: "charge.completed (verified via verif-hash header + server-side transaction verification)",
    securityNote: "Always enable 'Send failed webhooks' and verify the Secret Hash matches character-for-character for tamper-proof webhook integrity.",
  },
};

export type PolicyGuidanceItem = {
  field: string;
  pillar: "Confidentiality" | "Integrity" | "Availability";
  recommended: string;
  guidance: string;
};

export const PLATFORM_POLICY_GUIDES: PolicyGuidanceItem[] = [
  {
    field: "Inactivity Auto-Logout",
    pillar: "Confidentiality",
    recommended: "15 minutes (5–10 min for regulated banking/government)",
    guidance: "Automatically signs out unattended dashboards across all tabs and redirects back to the user's unique login door.",
  },
  {
    field: "Session Length",
    pillar: "Confidentiality",
    recommended: "480 minutes (8-hour workday)",
    guidance: "Maximum absolute session lifetime before re-authentication is required regardless of activity.",
  },
  {
    field: "Failed Login Lockout & Min Password Length",
    pillar: "Integrity",
    recommended: "5 attempts / 15-min lockout / 10+ chars",
    guidance: "Blocks brute-force credential stuffing and protects executive succession and appraisal records.",
  },
  {
    field: "2FA / Authenticator for Staff",
    pillar: "Confidentiality",
    recommended: "Enabled for all Platform & Institution Admins",
    guidance: "Enforces TOTP 6-digit authenticator verification plus one-time backup codes on privileged accounts.",
  },
  {
    field: "Audit Retention & Hash Chain",
    pillar: "Integrity",
    recommended: "7+ years",
    guidance: "Every configuration, login, succession decision, and export is SHA-256 hash-chained for tamper-evident compliance.",
  },
  {
    field: "Assisted Support Session Cap",
    pillar: "Availability",
    recommended: "30–60 minutes (consent-gated)",
    guidance: "Support officers can only assist inside a user's workspace after explicit user approval and within this time limit.",
  },
];
