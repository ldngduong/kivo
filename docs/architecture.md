# Architecture

MyWorkspace is a single-owner personal workspace. One account, one workspace,
one API process (plus as many queue workers as you care to run), PostgreSQL for
durable state, Redis for sessions, rate limits and BullMQ.

```text
┌──────────────┐      same origin (recommended)      ┌───────────────────────────┐
│ Browser SPA  │ ──────────────────────────────────► │ Nginx: / → static, /api → │
│ (Vue 3)      │ ◄────────── HttpOnly cookie ─────── │ NestJS                    │
└──────────────┘                                     └────────────┬──────────────┘
                                                                  │
        ┌───────────────────────────┬─────────────────────────────┼───────────────────────┐
        ▼                           ▼                             ▼                       ▼
  PostgreSQL 17              Redis 8 (sessions,           Google OIDC            Resend / Telegram
  (Prisma, migrations)       throttling, BullMQ)          (auth only)            (reminder delivery)
```

## 1. Startup and configuration

`src/config/env.schema.ts` declares every supported variable and validates the
whole environment with `class-validator` before Nest boots. `validateEnvironment`
coerces numbers, booleans and comma lists and fills defaults, so `ConfigService`
never hands out raw strings. `AppConfigService` (`src/config/configuration.ts`)
wraps `ConfigService` with typed getters and fails fast if
`APP_ENCRYPTION_KEY` does not decode to exactly 32 bytes.

`src/setup-app.ts` holds everything the real server and the integration tests
must share (request ids, global prefix, validation pipe, security headers, CSRF
protection, CORS, OpenAPI). `src/main.ts` only adds logging, shutdown hooks and
`listen()`.

## 2. Request lifecycle

1. **Request id** (`requestIdMiddleware`) runs before the body parser, so even a
   malformed JSON body or a rejected cross-origin request carries an id. It is
   echoed as `x-request-id` and included in every log line and error envelope.
2. **Security headers** (`app.useSecurityHeaders()`, helmet 8 defaults) and
   **CSRF protection** (`app.enableCsrfProtection()`) are installed as one
   framework request hook before routing. `GET`/`HEAD`/`OPTIONS` always pass;
   state-changing requests must be `Sec-Fetch-Site: same-origin|none` or carry a
   trusted `Origin`. Requests from non-browser clients (no `Origin`, no
   `Sec-Fetch-Site`) pass — they do not rely on ambient cookies.
3. **Rate limiting** (`@nestjs/throttler`, global, 180 req/min per IP) runs
   before authentication, so a flood of invalid cookies still counts.
4. **Session guard** (`SessionAuthGuard`, global, fail-closed) reads the opaque
   session cookie, validates the Redis record (idle + absolute expiry), loads the
   owner and attaches `request.user` / `request.session`. Routes must opt out
   with `@Public()`.
5. **Validation** (`ValidationPipe`, whitelist + reject unknown properties)
   converts query strings and validates DTOs; failures return `400` with a
   `details` array of `{ field, message }`.
6. **Controller → service → repository → policy.** Controllers only parse and
   annotate; services own business rules; repositories own scoped queries and
   transactions; policies hold relationship rules (for example a column must
   belong to the given board).

The global `HttpExceptionFilter` turns anything thrown into

```json
{ "statusCode": 404, "code": "NOT_FOUND", "message": "Task not found", "details": null, "requestId": "…" }
```

`AppException` carries a stable `code`; unknown errors become a logged
`500 INTERNAL_ERROR` with no internals in the body.

## 3. Authentication and sessions

Local authentication for a self-hosted, single-owner instance. There is **no
external identity provider**.

**Install (first run).** `GET /api/v1/auth/setup-status` answers
`{ installed: false }`, so the SPA shows the install screen. `POST
/api/v1/auth/setup` with `{ email, password, displayName, timezone? }`:

- works only while no `User` exists. The check and the insert run in one
  `SERIALIZABLE` transaction, so two concurrent installs cannot both win: the
  loser retries, sees the winner and receives `409 INSTALL_COMPLETED`;
- creates the single `User` (email + scrypt hash), the workspace and the default
  board with its columns;
- immediately issues the session and refresh cookies and returns the profile, so
  the owner is signed in when the wizard finishes.

**Sign-in.** `POST /api/v1/auth/login` with `{ email, password }`. The email is
normalised (trim + lower case) and looked up; the password is verified with
scrypt. An unknown account and a wrong password both spend the same work (a dummy
hash is verified when the row is missing) and both answer `401
INVALID_CREDENTIALS`, so response timing does not reveal which emails exist.
`needsRehash()` upgrades a stored hash when the scrypt parameters are raised.

**Passwords.** scrypt from `node:crypto`, `N=2^16, r=8, p=1` (~64 MiB per hash),
with a random 16-byte salt per password and the parameters stored in the hash
(`scrypt$ln=16,r=8,p=1$salt$key`). Minimum length is 12 characters. `POST
/api/v1/auth/password` changes it after verifying the current one.

**Session store.** The cookie holds 256 random bits. Redis stores
`myworkspace:session:<sha256(token)>` with the user id, creation time, last
activity, idle deadline and absolute deadline. A leaked Redis dump cannot be
replayed as cookies. Every request checks both deadlines; the idle deadline
slides (at most one write per minute) and is capped by the absolute deadline.
Sessions are short-lived (default 24 h absolute, 2 h idle).

**Refresh tokens.** A second `HttpOnly` cookie
(`myworkspace.refresh` / `__Host-myworkspace.refresh`) carries another 256-bit
opaque token with a longer lifetime (default 30 days):

- Redis stores only `myworkspace:refresh:<sha256>`, with the user id, a family id
  and a hard family expiry;
- `POST /api/v1/auth/refresh` atomically claims the token, revokes the old
  session, issues a new session **and** a new refresh token in the same family,
  and replaces both cookies;
- a rotated token is tombstoned; replaying it after a 10-second concurrency grace
  window is treated as theft and revokes the whole family (every descendant
  token), so a stolen cookie cannot outlive the legitimate rotation;
- logout revokes the session and the refresh family.

Nothing auth-related is ever written to `localStorage`, `sessionStorage` or
Pinia; there is no browser-visible JWT. CORS and CSRF both use the single
`FRONTEND_URL` allowlist.

## 4. Authorization

Every domain row belongs to a `Workspace`; every repository query filters by
`workspaceId` (or `userId` for notification channels). Client-supplied ids are
never trusted as ownership proof: a task id belonging to another workspace simply
does not match, so the API answers `404`. This is covered by IDOR tests that mint
a real session for a second, synthetic account.

## 5. Data model and ordering

`prisma/schema.prisma` is the source of truth; migrations are checked in.

- UUID primary keys generated by the API (`crypto.randomUUID()`), so ids are
  known before insert and can be used in idempotency keys.
- Instants are `timestamptz` in UTC. The owner's IANA timezone lives on `User`;
  reminders additionally store the timezone the local time was expressed in.
- Cascades follow ownership: deleting a user removes their workspace; deleting a
  board removes columns and tasks; deleting a task removes checklist items,
  label links and bookmark links. Deleting a bookmark collection sets
  `Bookmark.collectionId` to null (bookmarks survive). Deleting a column that
  still has tasks is refused with `409 COLUMN_NOT_EMPTY`.
- Reminder targets are polymorphic (`targetType` + `targetId`) by requirement, so
  they carry no foreign key; deleting a task or bookmark explicitly cancels its
  pending reminders in the same transaction.

**Task ordering.** `Task.position` is a dense, zero-based rank inside a column.
Moves and reindexes run in `SERIALIZABLE` transactions (retried on `P2034`), read
the affected columns, splice the moved id at the target index and rewrite the
positions. Small personal boards make this cheaper and far more predictable than
fractional indexes, and concurrent drags cannot produce duplicate positions.

**Search.** `pg_trgm` GIN indexes back the `ILIKE '%term%'` searches on task and
bookmark text; `GET /search` and the list endpoints share those indexes.

## 6. Bookmark preview pipeline

`POST /bookmarks` stores the URL and, unless the owner supplied metadata, queues
`bookmark-metadata:extract-metadata`. The worker (`MetadataProcessor`):

1. re-reads the bookmark and skips unless it is still `PENDING` for the same URL;
2. fetches the page through the SSRF-hardened client;
3. extracts Open Graph / Twitter / standard metadata with `cheerio` (never
   rendered, never evaluated);
4. writes the result through a conditional `UPDATE … WHERE previewStatus =
   'PENDING' AND url = …`, so a manual edit or URL change that happened meanwhile
   is never overwritten.

`previewStatus` is `PENDING | READY | FAILED | MANUAL`. Supplying metadata marks
the bookmark `MANUAL`; changing the URL resets it to `PENDING` and re-queues;
`POST /bookmarks/:id/refresh-preview` forces a re-fetch and returns `202`.

**SSRF defence** (`metadata/url-safety.ts`, `metadata/safe-http-client.ts`):

- only `http`/`https`, no embedded credentials, blocked hostnames
  (`localhost`, `*.local`, `*.internal`, cloud metadata names);
- the hostname is resolved and **every** address must be public unicast
  (RFC1918, loopback, link-local, CGNAT, multicast, reserved and IPv4-mapped
  forms are rejected);
- `net.connect` skips DNS for IP literals, so the address is validated before
  connecting *and* again in a custom `lookup` hook at connect time — closing the
  DNS-rebinding window;
- redirects are followed manually, at most `BOOKMARK_FETCH_MAX_REDIRECTS` hops,
  each re-validated; HTTPS → HTTP downgrades are refused;
- `identity` content-encoding only, `text/html`/`xhtml` only, a total timeout and
  a byte cap.

Failures are classified: blocked/unsupported/too-large are permanent, transient
network errors retry with exponential backoff (bounded), and the bookmark ends as
`FAILED` with a redacted reason that the UI can display.

## 7. Reminder reliability

The database is the source of truth; a Redis job is an optimisation.

- **Create/update/cancel** write the reminder row and (best-effort) add a BullMQ
  job whose id is `reminder:<id>:<scheduledAt ms>`. The API returns after the
  write; if enqueueing fails, the reconciliation scheduler recovers it.
- **Worker** (`ReminderProcessor`): skips unknown, stale (rescheduled),
  non-pending and not-yet-due jobs; atomically claims the reminder
  (`PENDING → PROCESSING`); ensures one `NotificationDelivery` per
  `(reminder, channel)` with a unique idempotency key; sends over every enabled,
  verified channel; skips deliveries already `SENT`; marks transient failures
  `PENDING` and rethrows so BullMQ retries with exponential backoff; marks
  permanent failures `FAILED` immediately; finally sets the reminder `SENT` only
  when every delivery was sent.
- **Retries**: 5 attempts with exponential backoff. A retried job can never send
  twice because the delivery row is the idempotency record and is re-read before
  each send.
- **Crash recovery**: `RemindersScheduler` runs at startup and every
  `REMINDER_RECONCILE_INTERVAL_MS`: releases reminders stuck in `PROCESSING` for
  more than 15 minutes and re-queues pending reminders due in the next window
  (deterministic job ids make re-queueing a no-op when the job still exists).
- **Graceful degradation**: with no verified channel the reminder fails with
  `No verified notification channel is configured for this account`, visible in
  the UI; a channel whose provider is not configured records
  `RESEND_API_KEY is not configured on this instance`.
- **Timezones**: clients send local wall-clock time plus an IANA zone; the server
  resolves it with `Intl` only. Ambiguous times resolve to the earlier instant
  (DST fall-back) and skipped times shift forward past the gap (spring-forward),
  matching `Temporal`'s `compatible` disambiguation. Impossible calendar dates
  are rejected.

## 8. Notification channels and provider credentials

- **Email** is delivered through the Resend API and may only target the owner's
  Google-verified address, so it is `verified` the moment it is created.
- **Telegram** starts unverified: the bot sends a 6-digit code to the chat
  (`POST /notification-channels/:id/verification`), the owner submits it
  (`POST /notification-channels/:id/verify`), and only then can the channel
  receive reminders. The code is stored as a SHA-256 hash in Redis with a
  10-minute TTL and a 5-attempt cap. Arbitrary chat ids never prove ownership.
- Channel configuration (chat id / address) is encrypted at rest with AES-256-GCM
  (`APP_ENCRYPTION_KEY`); the API decrypts it only to display the destination to
  its owner and to deliver.

**Provider credentials belong to the account.** The owner stores their own Resend
API key (+ sender) and Telegram bot token in Settings
(`GET/PUT/DELETE /api/v1/settings/providers`). They are encrypted with
AES-256-GCM in `UserProviderSettings`, never returned (only a `••••abcd` hint and
a `source: user | instance`), and resolved per delivery by
`ProviderConfigService`. The environment values (`RESEND_API_KEY`, `MAIL_FROM`,
`TELEGRAM_BOT_TOKEN`) are optional instance-wide fallbacks for self-hosters who
prefer one shared configuration. Because the lookup happens at send time, rotating
a key or bot token takes effect on the next reminder without a restart.

## 9. Observability and operations

- Pino structured logs (`nestjs-pino`): one JSON line per request with method,
  URL, status, duration and request id; `pretty` only in local development.
  Cookies, authorization headers and `set-cookie` are redacted.
- `/api/v1/health/live` is a pure process check; `/api/v1/health/ready` checks
  PostgreSQL (`SELECT 1`) and Redis (`PING`), and returns `503` with the failing
  dependency otherwise.
- Graceful shutdown closes Prisma, Redis, BullMQ workers and the scheduler.
- Compose: Postgres and Redis are not published outside the compose network
  (loopback-only port mappings exist for local tooling); the API exposes the
  OpenAPI document; migrations are a separate deployment step.

## 10. Deviations from the blueprint (and why)

The requirement document mandates a directory tree and URL contracts; the
implementation follows them with these documented deviations:

| Deviation | Reason |
| --- | --- |
| `api/` and `web/` instead of `backend/` and `frontend/` | The repository already contained both projects; renaming would break the owner's local setup. Conventions (separate npm projects, no workspace) are unchanged. |
| `modules/dashboard/` added | `GET /dashboard/summary` is in the frozen API contract but has no home in the mandated tree. |
| `modules/tasks/labels.*` + `/labels` endpoints | Labels are a must-ship task feature; the frozen list had no way to create or list them. |
| `PATCH /auth/me` | Account settings (display name, timezone) need a write endpoint. |
| `POST /auth/refresh` + rotating refresh cookie | The owner asked for refresh tokens; the access session stays short and opaque, no JWT is introduced. See `docs/decisions/0009`. |
| `settings/providers` endpoints + `UserProviderSettings` | The owner asked to configure Resend and Telegram per account instead of only via environment variables. See `docs/decisions/0010`. |
| `POST /auth/setup` + `GET /auth/setup-status` + email/password login | Owner decision: drop Google OAuth entirely; a first-run install screen creates the single owner, then the app signs in locally. No external identity provider, no `GOOGLE_*` or `AUTH_SECRET` variables. See `docs/decisions/0011`. |
| `POST /auth/password` | The install-created account needs a way to rotate its password. |
| `POST /notification-channels/:id/verify` and `/verification` | Required by "explicit chat linking/verification"; sends and confirms the Telegram code. |
| `DeliveryStatus.PENDING` added to the enum | The model in §5 lists `status` without values; a claimed-but-unacknowledged state is needed for idempotent retries. |
| `infrastructure/redis/` | Sessions, throttling and BullMQ all need Redis; there is no Redis folder in the mandated tree. |
| `common/openapi/`, `common/dto/`, `common/middleware/` | OpenAPI setup, shared response DTOs and the request-id middleware are cross-cutting. |
| No `@nestjs/authentication` | Its session store interfaces are database-shaped and the package is 0.1.x; the required Redis-backed opaque session plus Google OIDC is ~300 lines here, fully tested. See `docs/decisions/0001`. |
| Resend instead of SMTP/Nodemailer | Owner decision; see `docs/decisions/0008`. The adapter stays behind `EmailService`. |
| No `@nestjs/observe` | The scaffold enabled a hosted APM that requires sign-up keys; the requirement asks for Pino logging only. |
| `Session` is not a Prisma model | §2 requires a Redis-backed session store with server-side expiry; no session rows are persisted. |
