#!/usr/bin/env sh
# Restores a dump created by deploy/scripts/backup.sh.
# Stops the API first so nothing writes during the restore.
set -eu

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <backup.sql.gz>" >&2
  exit 1
fi

cd "$(dirname "$0")/../.."

# shellcheck disable=SC1091
. ./.env

backup="$1"
if [ ! -f "${backup}" ]; then
  echo "No such file: ${backup}" >&2
  exit 1
fi

echo "Stopping the API…"
docker compose stop api || true

echo "Restoring ${backup}…"
gunzip -c "${backup}" | docker compose exec -T postgres \
  psql -U "${POSTGRES_USER:-myworkspace}" -d "${POSTGRES_DB:-myworkspace}"

echo "Starting the API…"
docker compose start api
echo "Restore complete."
