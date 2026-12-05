#!/usr/bin/env bash
# Restores a dump created by deploy/scripts/backup.sh.
# Stops the API first so nothing writes during the restore.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <backup.sql.gz>" >&2
  exit 1
fi

backup_arg="$1"
if [ ! -f "${backup_arg}" ]; then
  echo "No such file: ${backup_arg}" >&2
  exit 1
fi
backup="$(cd "$(dirname "${backup_arg}")" && pwd)/$(basename "${backup_arg}")"

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "${repo_root}"

read_env_var() {
  local key="$1"
  local default_val="$2"
  if [ ! -f .env ]; then
    printf '%s' "${default_val}"
    return
  fi
  local line
  line="$(grep -E "^[[:space:]]*${key}=" .env | tail -n 1 || true)"
  if [ -z "${line}" ]; then
    printf '%s' "${default_val}"
    return
  fi
  local val="${line#*=}"
  val="${val%$'\r'}"
  val="${val#\"}"
  val="${val%\"}"
  val="${val#\'}"
  val="${val%\'}"
  printf '%s' "${val:-${default_val}}"
}

POSTGRES_USER="$(read_env_var POSTGRES_USER myworkspace)"
POSTGRES_DB="$(read_env_var POSTGRES_DB myworkspace)"

restart_api() {
  echo "Starting the API…"
  docker compose start api || true
}
trap restart_api EXIT

echo "Stopping the API…"
docker compose stop api || true

echo "Restoring ${backup}…"
gunzip -c "${backup}" | docker compose exec -T postgres \
  psql -v ON_ERROR_STOP=1 --single-transaction -U "${POSTGRES_USER}" -d "${POSTGRES_DB}"

echo "Restore complete."
