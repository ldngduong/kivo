#!/usr/bin/env sh
# Dumps the database to ./backups/myworkspace-<timestamp>.sql.gz
set -eu

cd "$(dirname "$0")/../.."
mkdir -p backups

# shellcheck disable=SC1091
. ./.env

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="backups/myworkspace-${timestamp}.sql.gz"

echo "Backing up to ${target}…"
docker compose exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-myworkspace}" -d "${POSTGRES_DB:-myworkspace}" \
  | gzip > "${target}"

echo "Done. Restore with deploy/scripts/restore.sh ${target}"
