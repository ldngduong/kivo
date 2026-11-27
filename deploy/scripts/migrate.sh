#!/usr/bin/env sh
# Applies the checked-in Prisma migrations as a controlled deployment step.
# Uses the "tools" image stage, which keeps the Prisma CLI.
set -eu

cd "$(dirname "$0")/../.."

echo "Applying database migrations…"
docker compose --profile tools run --rm migrate
echo "Migrations applied."
