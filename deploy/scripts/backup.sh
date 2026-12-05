#!/usr/bin/env bash
# Dumps the database to ./backups/myworkspace-<timestamp>.sql.gz
set -euo pipefail
umask 077

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "${repo_root}"
mkdir -p backups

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

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="backups/myworkspace-${timestamp}.sql.gz"
tmp_target="${target}.tmp"

cleanup() {
  rm -f "${tmp_target}"
}
trap cleanup EXIT

echo "Backing up to ${target}…"
docker compose exec -T postgres \
  pg_dump --clean --if-exists --no-owner -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  | gzip > "${tmp_target}"

mv "${tmp_target}" "${target}"
trap - EXIT

echo "Done. Restore with deploy/scripts/restore.sh ${target}"
