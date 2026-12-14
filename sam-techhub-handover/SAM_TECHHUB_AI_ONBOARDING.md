# TechHub Africa — Developer & AI Agent Deployment Handover (Sam)

Welcome! This package gives you (and your AI coding assistant) everything needed to deploy and run **3 new projects** on `techhubafrica.org`:

1. **Succession Planning System** — `https://succession.techhubafrica.org/`
2. **CRM (Messaging)** — `https://crm.techhubafrica.org/`
3. **Vault (Company Resources)** — `https://vault.techhubafrica.org/`

---

## 1. STRICT SCOPE & SAFETY RULES (READ FIRST — FOR HUMAN & AI AGENT)

This server hosts live production websites, APIs, emails, and databases under the same `techhub` Linux account.

### ALLOWED Paths & Resources (Your Workspace Only)
You may ONLY read/write/deploy inside these directories and create new databases prefixed for these 3 projects:

| Project | Live URL | Public Web Root (`documentroot`) | Private App / Backend Dir | Suggested Localhost Port (if Node/Python) |
| :--- | :--- | :--- | :--- | :--- |
| **Succession Planning** | `https://succession.techhubafrica.org/` | `/home/techhub/public_html/succession.techhubafrica.org` | `/home/techhub/apps/succession` | `127.0.0.1:3310` |
| **CRM (Messaging)** | `https://crm.techhubafrica.org/` | `/home/techhub/public_html/crm.techhubafrica.org` | `/home/techhub/apps/crm` | `127.0.0.1:3311` |
| **Vault (Resources)** | `https://vault.techhubafrica.org/` | `/home/techhub/public_html/vault.techhubafrica.org` | `/home/techhub/apps/vault` | `127.0.0.1:3312` |

### STRICTLY FORBIDDEN — DO NOT TOUCH, MODIFY, DELETE, OR RESTART
- **NEVER touch `/home/techhub/public_html/` root files** (`wp-*`, `wp-config.php`, `.htaccess`, `index.php`, etc.) or any other sibling folders:
  - `academy.techhubafrica.org`, `api.techhubafrica.org`, `bulk-email`, `email.techhubafrica.org`, `ems`, `events.techhubafrica.org`, `info.techhubafrica.org`, `letter`, `portal`, `portal.techhubafrica.org`, `professionals.techhubafrica.org`, `server.events.techhubafrica.org`, `server.mailing.events.techhubafrica.org`, `team.techhubafrica.org`, `tech4all-ai.techhubafrica.org`, `tech4all.techhubafrica.org`, `threatlock.techhubafrica.org`
- **NEVER touch existing `/home/techhub/apps/` sibling folders**:
  - `/home/techhub/apps/api`, `/home/techhub/apps/academy`
- **NEVER touch**:
  - `/home/techhub/mail`, `/home/techhub/etc`, `/home/techhub/ssl`, `/home/techhub/backups`, `/home/techhub/academy-db-backups`, or existing crontab entries
  - Existing entries in `/home/techhub/.ssh/authorized_keys` (`cursor@techhubafrica` and `ai-agent-deploy-techhub`)
- **NEVER touch existing production databases**:
  - `techhub_academy`, `techhub_emails`, `techhub_ems`, `techhub_portal`, `techhub_threatlock`, `techhub_website`
- **NEVER kill or restart processes or ports belonging to other apps**. Already-occupied ports include `3001`, `3024`, `3046`, `3049`, `3050`, `3102`, `3105`, `3180`, `3186`, `5432`, `5433`, `6379`, `6380`, `8080`, `9090`, `11234`. Always check `ss -tulpn` before starting a listener.

---

## 2. SSH Connection Setup

- **Host**: `server.kingadutechsolutions.com` (`72.61.193.202`)
- **Tailscale IP** *(if on Tailscale)*: `100.114.166.108`
- **Port**: `22`
- **Username**: `techhub`
- **Shell**: `/usr/local/cpanel/bin/jailshell`
- **Private Key File**: `techhub_ed25519` (included in this package)

### Step 1: Install the SSH key locally
Save `techhub_ed25519` and `techhub_ed25519.pub` into `~/.ssh/` (macOS/Linux: `chmod 600 ~/.ssh/techhub_ed25519`).

Add to `~/.ssh/config` (also in `ssh_config_snippet.txt`):
```sshconfig
Host techhub-deploy
    HostName server.kingadutechsolutions.com
    User techhub
    IdentityFile ~/.ssh/techhub_ed25519
    IdentitiesOnly yes
    StrictHostKeyChecking accept-new
```

### Step 2: Test SSH & verify paths
```bash
ssh techhub-deploy "whoami && node -v && php -v | head -n 1 && ls -ld /home/techhub/apps/{succession,crm,vault}"
```

### Step 3: Upload code (`rsync` / `scp`)
Example uploading CRM backend + frontend to `/home/techhub/apps/crm/`:
```bash
rsync -avz --exclude node_modules --exclude .git ./ techhub-deploy:/home/techhub/apps/crm/
```
*(Or upload static/PHP public files directly to `/home/techhub/public_html/crm.techhubafrica.org/`.)*

---

## 3. Runtime & Hosting Patterns (`Mixed: Node.js / Next.js / PHP`)

Installed server runtimes available in `techhub` SSH:
- **Node.js**: `v22.23.5` (`/opt/cpanel/ea-nodejs22/bin/node`, `npm`)
- **PHP**: `8.4.28` (`/usr/local/bin/php`, cPanel Apache `ea-php84`)
- **Python**: `/usr/bin/python3`
- **Databases**: MariaDB/MySQL (`127.0.0.1:3306`) and PostgreSQL (`127.0.0.1:5432`)

### Pattern A: Node.js / Next.js / Python App (Recommended for full-stack apps)
1. Put all source code, `.env`, and builds inside `/home/techhub/apps/<project>/` (never put `.env` inside `public_html`).
2. Start your server bound strictly to `127.0.0.1` on a free port (check `ss -tulpn` first — suggested: `3310` for succession, `3311` for crm, `3312` for vault).
3. `RewriteOptions AllowPerDirProxy` is **already enabled** in Apache for all 3 subdomains! Replace `/home/techhub/public_html/<subdomain>.techhubafrica.org/.htaccess` proxy rules (keeping `.well-known` excluded so AutoSSL renewals continue to work):

```apache
Options -Indexes
<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteRule ^\.well-known/ - [L]
    RewriteRule ^(.*)$ http://127.0.0.1:3310/$1 [P,L,QSA]
</IfModule>
<FilesMatch "^\.(env|git|htaccess|user\.ini)">
    Require all denied
</FilesMatch>
```
*(Make sure `mod_proxy` preserves `Host` or your app doesn't rely on unproxied host headers, and keep `X-Forwarded-Proto` handling clean behind Cloudflare `Full` SSL.)*

### Pattern B: PHP / Laravel App
1. Place core application, `.env`, `vendor/`, `app/` inside `/home/techhub/apps/<project>/`.
2. Deploy public entrypoints (`index.php`, `assets/`) into `/home/techhub/public_html/<subdomain>.techhubafrica.org/` pointing `require __DIR__.'/../../../apps/<project>/...'`.

### Pattern C: Static / Client SPA
Upload built files directly into `/home/techhub/public_html/<subdomain>.techhubafrica.org/` and keep the existing `.htaccess` security rules.

---

## 4. Creating MySQL & PostgreSQL Databases (via SSH)

You can create isolated databases and users directly as `techhub` using cPanel's `uapi` CLI — **do not touch existing `techhub_*` databases**. Use clean names like `techhub_succession`, `techhub_crm`, `techhub_vault` (note: cPanel names must keep `techhub_` prefix).

### Option 1: MySQL / MariaDB (`127.0.0.1:3306`)
```bash
# 1. Create database
uapi Mysql create_database name=techhub_crm

# 2. Create database user
uapi Mysql create_user name=techhub_crm_user password='CHANGE_THIS_STRONG_PASSWORD'

# 3. Grant privileges
uapi Mysql set_privileges_on_database user=techhub_crm_user database=techhub_crm privileges='ALL PRIVILEGES'
```
Connection string:
```env
DATABASE_URL="mysql://techhub_crm_user:CHANGE_THIS_STRONG_PASSWORD@127.0.0.1:3306/techhub_crm"
```

### Option 2: PostgreSQL (`127.0.0.1:5432`)
> **Important:** Server PostgreSQL uses `samerole` authentication in `pg_hba.conf`. Always create PostgreSQL databases and users with `uapi Postgresql ...` so cPanel automatically sets the required role memberships!

```bash
# 1. Create database
uapi Postgresql create_database name=techhub_vault

# 2. Create database user
uapi Postgresql create_user name=techhub_vault_user password='CHANGE_THIS_STRONG_PASSWORD'

# 3. Grant privileges (also configures samerole membership automatically)
uapi Postgresql grant_all_privileges user=techhub_vault_user database=techhub_vault
```
Connection string:
```env
DATABASE_URL="postgresql://techhub_vault_user:CHANGE_THIS_STRONG_PASSWORD@127.0.0.1:5432/techhub_vault"
```

### Local SSH Database Tunnels (for TablePlus / DBeaver / pgAdmin / Prisma)
```bash
# MySQL tunnel (connect locally to 127.0.0.1:3307)
ssh -L 3307:127.0.0.1:3306 techhub-deploy -N

# PostgreSQL tunnel (connect locally to 127.0.0.1:5433)
ssh -L 5433:127.0.0.1:5432 techhub-deploy -N
```

---

## 5. Pre-Go-Live Verification Checklist
1. Confirm app writes **only** inside its assigned `/home/techhub/apps/<project>` and `/home/techhub/public_html/<subdomain>`.
2. Confirm `.env` and database credentials are outside `public_html` (`chmod 600 .env`).
3. Confirm `curl -I https://<subdomain>.techhubafrica.org/` returns `200 OK` (not `403`/`502`).
4. Confirm `curl -I https://<subdomain>.techhubafrica.org/.env` and `/.htaccess` return `403 Forbidden`.
5. Confirm no sibling subdomains (`academy`, `api`, `email`, `events`, `portal`, `professionals`, `team`, `tech4all`, `threatlock`) were modified.

---

## Appendix: Raw Private Key (`techhub_ed25519`)
*(Also attached as a standalone file `techhub_ed25519` inside the ZIP.)*

```text
-----BEGIN OPENSSH PRIVATE KEY-----
b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW
QyNTUxOQAAACBwpookfiO3e9Ii2TIIcUyS7OrWPbrgRFiDq5AME11S8AAAAKBDwxyrQ8Mc
qwAAAAtzc2gtZWQyNTUxOQAAACBwpookfiO3e9Ii2TIIcUyS7OrWPbrgRFiDq5AME11S8A
AAAEC24Ub78asEmS3duTonrdR/NtglC0VlpJ8CTItlmlekTnCmiiR+I7d70iLZMghxTJLs
6tY9uuBEWIOrkAwTXVLwAAAAF2FpLWFnZW50LWRlcGxveS10ZWNoaHViAQIDBAUG
-----END OPENSSH PRIVATE KEY-----
```
