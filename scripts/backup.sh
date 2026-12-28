#!/usr/bin/env bash
# Makes one encrypted copy of the database. Usage: DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/backup.sh [folder]
# Restore it with scripts/restore.sh. Without the passphrase the copy is useless, so keep that somewhere safe.
set -euo pipefail
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"
url="${MIGRATION_DATABASE_URL:-${DATABASE_URL:?Set DATABASE_URL}}"
out="${1:-.}/gymdost-$(date -u +%Y%m%dT%H%M%SZ).dump.enc"
umask 077
pg_dump "$url" --format=custom --no-owner --schema=gymdost \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$out"
# Read all of it back before trusting it
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$out" | pg_restore --file=- | grep -c "^COPY gymdost\." >/dev/null || { echo "The backup can't be read back" >&2; exit 1; }
echo "$out"
