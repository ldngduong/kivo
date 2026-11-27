# MyWorkspace API

Backend for MyWorkspace: a single-owner personal workspace with boards, tasks,
bookmarks with previews, reminders delivered over Telegram/email, search and a
dashboard. NestJS 12 · TypeScript · Prisma 7 · PostgreSQL 17 · Redis + BullMQ.

- Product/requirements: [`../MyWorkspace_REQUIREMENTS.md`](../MyWorkspace_REQUIREMENTS.md)
- Architecture: [`../docs/architecture.md`](../docs/architecture.md)
- API reference: [`../docs/api-contract.md`](../docs/api-contract.md)
- Decisions: [`../docs/decisions/`](../docs/decisions/)

## Requirements

- Node.js 24+ (the development machine used Node 26)
- PostgreSQL 17
- Redis 8

## Quick start

```bash
cp .env.example .env          # set APP_ENCRYPTION_KEY and the database/redis URLs
npm install

# Postgres + Redis: either the compose services or your own instances
docker compose -f ../compose.yml up -d postgres redis   # loopback ports 5433 / 6380
# …or point DATABASE_URL / REDIS_URL in .env at existing servers

npx prisma migrate deploy     # apply the checked-in migrations
npx prisma generate           # generate the typed client into src/generated/prisma
npm run start:dev
```

Open the frontend (or `http://localhost:3002/api/v1/setup-status`): a fresh
database reports `installed: false`, so the app shows the **install screen**.
Create the owner there — that account is then used to sign in with email and
password. `npm run prisma:seed` is optional demo data; it creates an owner, so the
install screen is skipped afterwards.

The API listens on `http://localhost:3002`:

- Swagger UI: <http://localhost:3002/api/v1/docs>
- OpenAPI JSON (source for `openapi-typescript`): <http://localhost:3002/api/v1/openapi.json>
- Liveness: `/api/v1/health/live`, readiness: `/api/v1/health/ready`

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run start:dev` | Watch mode |
| `npm run build` / `npm start` | Compile to `dist/` / run the build |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | oxlint with type-aware rules |
| `npm run format` / `format:check` | Prettier |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Integration/E2E tests against real Postgres + Redis |
| `npm run prisma:migrate` | Create + apply a dev migration |
| `npm run prisma:deploy` | Apply checked-in migrations (deployments) |
| `npm run prisma:seed` | Seed a demo owner (idempotent) |

## Configuration

Every variable is validated at startup (`src/config/env.schema.ts`): a missing or
malformed required value stops the process with a readable message instead of
failing on the first request. `.env.example` documents each one. The important
groups:

| Group | Variables |
| --- | --- |
| Runtime | `NODE_ENV`, `PORT`, `FRONTEND_URL` (CORS + CSRF), `DATABASE_URL`, `REDIS_URL`, `TRUST_PROXY` |
| Secrets | `APP_ENCRYPTION_KEY` (AES-256-GCM at rest) |
| Sessions | `SESSION_ABSOLUTE_TTL_HOURS`, `SESSION_IDLE_TTL_HOURS`, `REFRESH_TOKEN_TTL_DAYS`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN` |
| Delivery fallbacks | `RESEND_API_KEY`, `MAIL_FROM`, `RESEND_API_BASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_API_BASE_URL` — optional; each account normally configures its own credentials in Settings |
| Previews | `BOOKMARK_FETCH_TIMEOUT_MS`, `BOOKMARK_FETCH_MAX_BYTES`, `BOOKMARK_FETCH_MAX_REDIRECTS` |
| Logging | `LOG_LEVEL`, `LOG_FORMAT` (`json` or `pretty`) |

Generate the secret:

```bash
openssl rand -base64 32   # APP_ENCRYPTION_KEY — must decode to exactly 32 bytes
```

Authentication is local: the first run shows an install screen
(`POST /api/v1/auth/setup`) that creates the only account; afterwards the owner
signs in with email + password (`POST /api/v1/auth/login`). Passwords are scrypt
hashes. There is no external identity provider, no `GOOGLE_*` variable and no
`AUTH_SECRET`. Resend and Telegram credentials are configured per account from
Settings, not in `.env`.

### Ports and the environment

There is exactly **one** frontend setting:

| Variable | Value in development | Meaning |
| --- | --- | --- |
| `FRONTEND_URL` | `http://localhost:5179` | Browser origin(s) allowed to call the API. Comma separated. Drives CORS and CSRF protection. |
| `PORT` | `3002` | Where the API listens. The browser calls it directly in development. |

Examples:

```bash
# One frontend, API called cross-origin (development, no proxy)
FRONTEND_URL=http://localhost:5179

# Several frontends share the same API
FRONTEND_URL=https://app.example.com,https://admin.example.com

# Same-origin behind Nginx (production)
FRONTEND_URL=https://app.example.com
```

Cookies stay `SameSite=Lax` for different ports on the same host (`localhost:5179`
→ `localhost:3002` is same-site). Only a truly cross-site frontend needs
`COOKIE_SAMESITE=none` with `COOKIE_SECURE=true`.

## Tests

```bash
npm test          # 124 unit tests: timezones/DST, SSRF policy, extractor,
                  # encryption, password hashing, sessions, refresh, providers
npm run test:e2e  # 83 integration tests against Postgres + Redis
```

The E2E suite boots the real `AppModule`, installs an owner through
`POST /auth/setup` and signs in with the local credentials. It covers:

- Auth: install lock (`409`), weak password rejection, wrong password / unknown
  email, password change, logout revocation, refresh rotation and replay
  detection, server-side idle expiry, CORS and CSRF rejection.
- Tasks/boards: ordering, moves across columns, checklists, labels, pagination,
  and cross-workspace (IDOR) attempts with a synthetic second account.
- Bookmarks: malformed/malicious URLs, loopback and metadata-address blocking,
  manual overrides, tags, collections.
- Reminders: timezone/DST resolution, target validation, cancellation,
  idempotent delivery on retry, transient vs permanent failures.

They require `TEST_DATABASE_URL` and `TEST_REDIS_URL` (see `.env.example`); the
test setup truncates those databases, so **never point them at real data**.

## Docker

```bash
docker build -t myworkspace-api ./api
docker run --env-file .env -p 3002:3002 myworkspace-api
```

Or from the repository root: `docker compose up -d --build` (API + Postgres +
Redis, optionally `--profile web` for the frontend image).

## Layout

```text
src/
├── main.ts, setup-app.ts, app.module.ts
├── config/          validated environment + typed AppConfigService
├── common/          filters, guards helpers, pipes, decorators, utils, OpenAPI
├── infrastructure/  Prisma, Redis, BullMQ, Resend, Telegram
├── jobs/            queue producers
└── modules/         auth, users, workspaces, boards, tasks, bookmarks,
                     reminders, notifications, search, dashboard, health
prisma/              schema, versioned migrations, seed
test/                e2e specs + fake identity provider and fixtures
```

## Known limitations

- Single owner by design: no registration, invitations, or multi-tenant RBAC.
- Rate limiting is in-process; a multi-replica deployment would need a shared
  throttler storage.
- Reminder retries cover transient provider errors; a provider that is down for
  hours ends as `FAILED` and must be rescheduled by the owner.
- Preview extraction supports HTML pages only (no JavaScript rendering).
