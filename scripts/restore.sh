#!/usr/bin/env bash
# Puts a backup into an EMPTY database. Usage: DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/restore.sh file.dump.enc
set -euo pipefail
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
url="${MIGRATION_DATABASE_URL:-${DATABASE_URL:?Set DATABASE_URL}}"
if [ "$(psql "$url" -Atc "select count(*) from pg_namespace where nspname = 'gymdost'")" != 0 ]; then
  echo "This database already holds GymDost data. Restore into a new, empty one." >&2; exit 1
fi
psql "$url" -v ON_ERROR_STOP=1 -q <<'SQL'
do $$ begin if not exists (select 1 from pg_roles where rolname = 'gymdost_app') then create role gymdost_app nologin nobypassrls; end if; end $$;
do $$ begin execute format('grant gymdost_app to %I', current_user); end $$;
SQL
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$1" | pg_restore --dbname="$url" --no-owner --exit-on-error --single-transaction
psql "$url" -Atc "select 'restored: ' || (select count(*) from gymdost.gyms) || ' gyms, ' || (select count(*) from gymdost.members) || ' members, ' || (select count(*) from gymdost.payments) || ' payments'"
