# Kivo

Self-hosted, single-owner personal workspace for managing Kanban tasks, bookmarks, and timezone-aware reminders.

## Stack

| Layer | Technologies |
| --- | --- |
| Backend (`api/`) | NestJS 12, TypeScript, Prisma 7, PostgreSQL, Redis, BullMQ, Pino, OpenAPI/Swagger |
| Frontend (`web/`) | Vue 3, Vite, TypeScript, Pinia, TanStack Query, VeeValidate, Zod, Tailwind CSS, vue-i18n |
| Deployment | Docker Compose + Nginx, or PM2 (`ecosystem.config.cjs`) |

## Features

- **First-run owner setup and local auth**: `POST /api/v1/auth/setup` creates the single owner account (optionally gated by `INSTALL_TOKEN`), hashes passwords with scrypt, and issues Redis-backed opaque session and rotating refresh cookies (`HttpOnly`, `SameSite=Lax`, `__Host-` prefix over HTTPS).
- **Workspaces, boards, and tasks**: Multi-workspace isolation (`X-Workspace-Id`), boards, columns, drag-and-drop task ordering, priorities, due dates, checklists, labels, task archiving, cover images, and pagination.
- **Bookmarks and collections**: Bookmark storage with SSRF-hardened metadata extraction, optional Firecrawl fallback, tags, collections, and task links.
- **Timezone-aware reminders**: Scheduled in IANA timezones with DST handling and delivered through BullMQ via Resend email (and Telegram channels), keeping task due-date auto-reminders separate from manual reminders.
- **Authenticated object storage**: Cloudflare R2 image uploads validated by raster magic bytes (JPEG, PNG, WebP, GIF; max 10 MB) with owner-scoped read and delete endpoints.
- **Quick search**: Keyboard-driven (`Ctrl/Cmd+K`) global search across tasks and bookmarks within the active workspace.
- **Encrypted provider settings**: Per-account Resend, Cloudflare R2, and Firecrawl credentials stored with `AES-256-GCM`, with environment-variable fallbacks optional.

## Repository Structure

```text
api/                        NestJS API, Prisma schema & migrations, unit & E2E tests
web/                        Vue 3 SPA (English & Vietnamese i18n)
deploy/                     Nginx config, container Dockerfiles, backup scripts
docs/                       Architecture notes, API contract, ADRs
compose.yml                 Docker Compose stack (Postgres, Redis, API, Web)
ecosystem.config.cjs        PM2 process configuration for bare-metal / VM deploys
.env.example                Compose environment template
```

## Local Development

### Prerequisites

- Node.js 22+
- PostgreSQL 17+
- Redis 8+

### 1. Start backing services

```bash
docker compose up -d postgres redis
```

This exposes PostgreSQL on `127.0.0.1:5433` and Redis on `127.0.0.1:6380` by default (or point `DATABASE_URL` and `REDIS_URL` to your local instances).

### 2. Run the API

```bash
cd api
cp .env.example .env
# Generate APP_ENCRYPTION_KEY (32 bytes, base64):
# openssl rand -base64 32
npm ci
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run start:dev
```

Endpoints in development:

- API base: `http://localhost:3002/api/v1`
- Swagger UI: `http://localhost:3002/api/v1/docs`
- OpenAPI JSON: `http://localhost:3002/api/v1/openapi.json`
- Health checks: `/api/v1/health/live`, `/api/v1/health/ready`

### 3. Run the Web App

```bash
cd web
npm ci
npm run dev
```

Vite runs on `http://localhost:5179` and proxies `/api` requests to `http://localhost:3002`. For split-origin deployments, set `VITE_API_BASE_URL` at build time and add the frontend origin to `FRONTEND_URL` in `api/.env`.

## Production Deployment

### Option A: Docker Compose (same-origin via Nginx)

```bash
cp .env.example .env
# Configure POSTGRES_PASSWORD, APP_ENCRYPTION_KEY, FRONTEND_URL, and optional INSTALL_TOKEN
docker compose --profile tools run --rm migrate
docker compose up -d --build
docker compose --profile web up -d --build
```

The `web` container serves the built SPA and proxies `/api` to `api` with `client_max_body_size 11m`.

### Option B: PM2 (`ecosystem.config.cjs`)

1. Configure `api/.env` (`NODE_ENV=production`, `PORT=3002`, `FRONTEND_URL`, `DATABASE_URL`, `REDIS_URL`, `APP_ENCRYPTION_KEY`, `TRUST_PROXY=1`, optional `INSTALL_TOKEN`) and `web/.env.production` (`VITE_API_BASE_URL`).
2. Install, migrate, and build both projects:

```bash
cd api && npm ci && npx prisma generate --config prisma7.config.ts && npx prisma migrate deploy --config prisma7.config.ts && npm run build
cd ../web && npm ci && npm run build
```

3. Start processes with PM2 (`kivo-api` on port `3002`, `kivo-web` on port `3003`):

```bash
pm2 start ecosystem.config.cjs --update-env
pm2 save
```

On first visit, open `/setup` to create the owner account. If `INSTALL_TOKEN` is set in `api/.env`, enter that token during setup.

## Verification

```bash
# Backend checks (129 unit tests, 94 E2E tests against TEST_DATABASE_URL and TEST_REDIS_URL)
npm --prefix api run lint
npm --prefix api run typecheck
npm --prefix api run build
npm --prefix api run test
npm --prefix api run test:e2e

# Frontend typecheck and production build
npm --prefix web run build
```

## Security and Contributing

- Security model and vulnerability reporting: [SECURITY.md](SECURITY.md)
- Development conventions: [CONTRIBUTING.md](CONTRIBUTING.md)
- Architecture and API contract: [docs/architecture.md](docs/architecture.md), [docs/api-contract.md](docs/api-contract.md)
