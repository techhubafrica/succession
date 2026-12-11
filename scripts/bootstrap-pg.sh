#!/usr/bin/env bash
set -euo pipefail

# Non-destructive PostgreSQL bootstrap for Aegis
# Reads credentials from .env.local and provisions a least-privilege role + database.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/.env.local"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: $ENV_FILE not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5435}"
PGDATABASE="${PGDATABASE:-aegis}"
PGUSER="${PGUSER:-aegis_app}"

if [[ -z "${PGPASSWORD:-}" ]]; then
  echo "Error: PGPASSWORD is empty in .env.local" >&2
  exit 1
fi

echo "==> Checking PostgreSQL cluster on port $PGPORT..."
pg_isready -h "$PGHOST" -p "$PGPORT"

echo "==> Creating or updating least-privilege role '$PGUSER' and database '$PGDATABASE'..."
(cd / && sudo -u postgres psql -p "$PGPORT" -v ON_ERROR_STOP=1 \
  -v app_user="$PGUSER" \
  -v app_pass="$PGPASSWORD" \
  -v app_db="$PGDATABASE" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', :'app_user', :'app_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_pass') \gexec

SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8''', :'app_db', :'app_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'app_db') \gexec
SQL
)

(cd / && sudo -u postgres psql -p "$PGPORT" -d "$PGDATABASE" -v ON_ERROR_STOP=1 \
  -v app_user="$PGUSER" \
  -v app_db="$PGDATABASE" <<'SQL'
SELECT format('GRANT CONNECT, TEMP ON DATABASE %I TO %I', :'app_db', :'app_user') \gexec
SELECT format('GRANT USAGE, CREATE ON SCHEMA public TO %I', :'app_user') \gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'app_user') \gexec
SQL
)

echo "==> Verifying TCP connection as '$PGUSER' on $PGHOST:$PGPORT/$PGDATABASE..."
PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -c "SELECT current_database(), current_user, inet_server_addr(), inet_server_port(), version();"

echo "==> PostgreSQL bootstrap complete!"
