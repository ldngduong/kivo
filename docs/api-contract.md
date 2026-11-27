# API contract (v1)

Base path: **`/api/v1`**. JSON in, JSON out. The authoritative machine-readable
version is the OpenAPI document at `/api/v1/openapi.json` (UI at `/api/v1/docs`).

Generate the frontend types from it — do not hand-maintain duplicates:

```bash
npx openapi-typescript http://localhost:3002/api/v1/openapi.json -o src/lib/api/generated/schema.d.ts
```

## Conventions

| Topic | Rule |
| --- | --- |
| Auth | Opaque session cookie (`HttpOnly`, `SameSite=Lax`). Send it with `withCredentials: true`. No tokens in JS. |
| CORS/CSRF | `FRONTEND_URL` (comma separated) is the single allowlist for both: CORS answers preflights, the built-in Fetch Metadata check accepts state-changing requests whose `Origin` is in it. |
| IDs | UUID v4 strings. |
| Dates | ISO 8601 UTC instants (`2026-11-19T04:30:00.000Z`). Reminders take a local wall-clock string plus an IANA timezone instead. |
| Pagination | `GET` lists return `{ data: T[], meta: { page, limit, total, totalPages } }`. `page` starts at 1; `limit` is capped at 100. |
| Single items | Returned as a bare object (no wrapper). |
| Errors | `{ statusCode, code, message, details?, requestId }`. `details` is a `{field,message}[]` for validation failures. |
| Deletion | `204 No Content`. |
| Idempotency | Moves, reorders and cancellations are safe to retry. |
| Rate limits | 180 requests/minute per IP globally; auth routes are tighter and return `429 RATE_LIMITED`. |

### Error codes

| HTTP | `code` | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | Body/query failed DTO validation (see `details`) |
| 400 | `BAD_REQUEST` | Semantically invalid request (bad URL, impossible date, …) |
| 400 | `TIMEZONE_INVALID` | Not an IANA timezone |
| 400 | `SCHEDULE_IN_PAST` | Reminder scheduled in the past |
| 400 | `INVALID_REMINDER_TARGET` | Missing/unknown/forbidden target |
| 400 | `CHANNEL_NOT_CONFIGURED` | No Resend key / Telegram bot token (Settings or instance env) |
| 400 | `CHANNEL_NOT_VERIFIED` | The channel must be verified first |
| 400 | `CHANNEL_UNREACHABLE` | The bot could not message that chat |
| 400 | `CHANNEL_ALREADY_VERIFIED` | Nothing left to verify |
| 400 | `TOO_MANY_ATTEMPTS` | Verification code attempts exhausted |
| 401 | `UNAUTHENTICATED` | No/expired/revoked session, or invalid refresh token |
| 401 | `INVALID_CREDENTIALS` | Wrong email/password, or wrong current password |
| 403 | `FORBIDDEN` | Cross-origin state-changing request, or generic denial |
| 409 | `INSTALL_COMPLETED` | Setup attempted after the owner exists |
| 404 | `NOT_FOUND` | Missing, or belongs to another workspace |
| 409 | `CONFLICT` | State conflict (e.g. editing a non-pending reminder) |
| 409 | `COLUMN_NOT_EMPTY` | Column still contains tasks |
| 409 | `DUPLICATE_RESOURCE` | Duplicate label/collection name |
| 429 | `RATE_LIMITED` | Throttled |
| 500 | `INTERNAL_ERROR` | Unexpected failure; the `requestId` is in the logs |
| 503 | `SERVICE_UNAVAILABLE` | Session store unavailable |

---

## Auth (local, install on first run)

No external identity provider. On a fresh database the SPA shows an **install**
screen; afterwards the owner signs in with email + password.

### `GET /auth/setup-status`

Public. `200 { "installed": false }` until the owner account exists. The frontend
must call this before deciding between the install screen and the login screen.

### `POST /auth/setup`

Public, only while `installed` is false.

```json
{
  "email": "owner@example.com",
  "password": "correct horse battery staple",
  "displayName": "Workspace owner",
  "timezone": "Asia/Bangkok"
}
```

- `201 CurrentUserDto`, and the response sets the session **and** refresh cookies
  (the owner is signed in when the wizard finishes).
- Password: 12–128 characters. The unique email is normalised (trim + lower case).
- `409 INSTALL_COMPLETED` if a user already exists.
- `400 VALIDATION_FAILED` / `400 TIMEZONE_INVALID` for bad input.
- Limited to 30 requests/minute.

### `POST /auth/login`

Public.

```json
{ "email": "owner@example.com", "password": "correct horse battery staple" }
```

- `200 CurrentUserDto` + session and refresh cookies.
- `401 INVALID_CREDENTIALS` for both an unknown email and a wrong password (the
  message is the same and the time is comparable).
- Limited to 10 requests/minute per IP.

### `POST /auth/refresh`

Requires the `HttpOnly` refresh cookie (no body). Atomically rotates it: the old
refresh token and the old session are invalidated, a new session cookie and a new
refresh cookie are set, and the current user is returned.

- `200` → `CurrentUserDto` (same shape as `GET /auth/me`)
- `401 UNAUTHENTICATED` → no cookie, expired family, or a replayed token (which
  revokes the whole token family; the frontend must send the user to `/login`)
- `429 RATE_LIMITED` → 60 requests/minute

This is the endpoint the Axios 401 interceptor calls exactly once before clearing
auth state. Do not call it in parallel with itself; concurrent calls are handled,
but only one rotation wins.

### `GET /auth/me`

`200`:

```json
{
  "id": "a29de020-4b57-485c-9fd3-41173b1fc968",
  "email": "owner@example.com",
  "displayName": "Workspace owner",
  "timezone": "Asia/Bangkok",
  "workspace": { "id": "b8456552-beb4-48ee-95fe-30ab635986d3", "name": "My workspace" },
  "createdAt": "2026-11-19T04:03:55.165Z"
}
```

`401` when unauthenticated (expected on startup; do not treat as an error page).

### `PATCH /auth/me`

Body (at least one): `displayName` (1–80 chars), `timezone` (IANA). Returns the
same shape as `GET /auth/me`.

```json
{ "displayName": "Renamed owner", "timezone": "Europe/Berlin" }
```

`400 TIMEZONE_INVALID` for unknown zones.

### `POST /auth/password`

Authenticated. Changes the password; the current session stays valid.

```json
{ "currentPassword": "…", "newPassword": "a-brand-new-password-123" }
```

- `204` on success.
- `400 INVALID_CREDENTIALS` when the current password is wrong.
- New password: 12–128 characters.

### `POST /auth/logout`

`204`. Revokes the server-side session and refresh family and clears both
cookies. Safe to call without a session.

---

## Workspaces

### `GET /workspaces/current`

```json
{ "id": "b8456552-…", "name": "My workspace", "createdAt": "2026-11-19T04:03:55.183Z" }
```

---

## Boards and columns

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/boards` | — | `BoardResponseDto[]` ordered by position |
| `POST` | `/boards` | `{ name, columns?: string[] }` | `201 BoardResponseDto` |
| `PATCH` | `/boards/:id` | `{ name?, position? }` | `200 BoardResponseDto` |
| `DELETE` | `/boards/:id` | — | `204` (cascades columns + tasks) |
| `POST` | `/boards/:id/columns` | `{ name, position? }` | `201 BoardColumnResponseDto` |
| `PATCH` | `/columns/:id` | `{ name?, position? }` | `200 BoardColumnResponseDto` |
| `DELETE` | `/columns/:id` | — | `204` or `409 COLUMN_NOT_EMPTY` |
| `POST` | `/columns/reorder` | `{ boardId, columnIds: string[] }` | `200 BoardColumnResponseDto[]` |

`BoardResponseDto`:

```json
{
  "id": "502f46a9-…",
  "name": "My board",
  "position": 0,
  "columns": [
    { "id": "a83b52b8-…", "name": "To do", "position": 0, "taskCount": 2 },
    { "id": "260ef980-…", "name": "In progress", "position": 1, "taskCount": 1 }
  ],
  "createdAt": "2026-11-19T04:03:55.183Z",
  "updatedAt": "2026-11-19T04:03:55.183Z"
}
```

`columnIds` in a reorder must be **all** columns of the board, exactly once,
otherwise `400`.

---

## Tasks

### `GET /tasks`

Query: `boardId?`, `columnId?`, `labelId?`, `status?` (`open|completed|all`,
default `all`), `search?`, `page?` (default 1), `limit?` (default 50, max 100).

Ordered by column position, then task position.

```json
{
  "data": [
    {
      "id": "b4648fe7-…",
      "boardId": "502f46a9-…",
      "columnId": "a83b52b8-…",
      "title": "Smoke task",
      "description": "created by the smoke script",
      "priority": "URGENT",
      "position": 0,
      "dueAt": "2026-11-20T03:00:00.000Z",
      "completedAt": null,
      "isCompleted": false,
      "labels": [{ "id": "15e4801a-…", "name": "Deep work", "color": "#4f46e5" }],
      "checklist": [{ "id": "…", "text": "Draft", "completed": false, "position": 0 }],
      "bookmarkIds": ["d2ebd58d-…"],
      "createdAt": "2026-11-19T04:05:11.000Z",
      "updatedAt": "2026-11-19T04:05:11.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 50, "total": 1, "totalPages": 1 }
}
```

### `POST /tasks`

```json
{
  "boardId": "502f46a9-…",
  "columnId": "a83b52b8-…",
  "title": "Write the release notes",
  "description": "optional",
  "priority": "HIGH",
  "dueAt": "2026-12-01T09:00:00+07:00",
  "labelIds": [],
  "bookmarkIds": []
}
```

`priority` ∈ `LOW | MEDIUM | HIGH | URGENT` (default `MEDIUM`). New tasks are
appended to the column. `400` when the column does not belong to the board.

### `GET /tasks/:id` → `TaskResponseDto`
### `PATCH /tasks/:id`

`{ title?, description?, priority?, dueAt?, isCompleted?, columnId?, labelIds?, bookmarkIds? }`

- `dueAt: null` clears it; `isCompleted: true/false` sets/clears `completedAt`.
- `columnId` appends the task to that column (use `/move` for a precise index).
- `labelIds`/`bookmarkIds` replace the links; unknown ids → `404`.
- `description: null` clears it.

### `DELETE /tasks/:id` → `204` (pending reminders targeting it are cancelled)

### `POST /tasks/:id/move`

```json
{ "columnId": "260ef980-…", "index": 0 }
```

`index` is clamped to the column length. Positions of both affected columns are
rewritten densely; the response is the moved task.

### Checklists

| Method | Path | Body |
| --- | --- | --- |
| `POST` | `/tasks/:id/checklist` | `{ text, position? }` → `201` |
| `PATCH` | `/checklist-items/:id` | `{ text?, completed?, position? }` |
| `DELETE` | `/checklist-items/:id` | — → `204` |

`ChecklistItemResponseDto`: `{ id, text, completed, position }`.

### Labels

| Method | Path | Body |
| --- | --- | --- |
| `GET` | `/labels` | — → `LabelResponseDto[]` |
| `POST` | `/labels` | `{ name (≤40), color (#RRGGBB) }` → `201`, `409 DUPLICATE_RESOURCE` |
| `PATCH` | `/labels/:id` | `{ name?, color? }` |
| `DELETE` | `/labels/:id` | — → `204` (task links removed, tasks stay) |

---

## Bookmarks

### `GET /bookmarks`

Query: `collectionId?`, `tag?` (exact name), `search?`, `previewStatus?`
(`PENDING|READY|FAILED|MANUAL`), `page?`, `limit?`.

`BookmarkResponseDto`:

```json
{
  "id": "ae51fe0d-…",
  "url": "https://example.com/",
  "title": "Example Domain",
  "description": null,
  "imageUrl": null,
  "faviconUrl": "https://example.com/favicon.ico",
  "previewStatus": "READY",
  "previewError": null,
  "collectionId": null,
  "tags": ["smoke"],
  "taskIds": [],
  "lastPreviewAt": "2026-11-19T04:07:12.000Z",
  "createdAt": "2026-11-19T04:05:12.144Z",
  "updatedAt": "2026-11-19T04:07:12.000Z"
}
```

### `POST /bookmarks`

```json
{ "url": "https://example.com/", "title": "optional", "description": "optional", "collectionId": null, "tags": ["reference"] }
```

- URL must be absolute `http(s)` without credentials → `400 BAD_REQUEST`
  otherwise. Private/loopback URLs are accepted as bookmarks but their preview
  fails safely with `previewStatus: "FAILED"` and a redacted `previewError`.
- Without `title`/`description` the bookmark is `PENDING` and a preview is queued.
- With `title`/`description` it is `MANUAL` and no preview is fetched.
- Tags are trimmed, de-duplicated case-insensitively and created on demand.

### `PATCH /bookmarks/:id`

`{ url?, title?, description?, imageUrl?, faviconUrl?, collectionId?, tags? }`

- Changing `url` resets the preview to `PENDING` and re-queues it.
- Editing any metadata field marks it `MANUAL` (extraction will not overwrite).
- `collectionId: null` detaches it from its collection.

### `DELETE /bookmarks/:id` → `204` (pending reminders targeting it are cancelled)

### `POST /bookmarks/:id/refresh-preview` → `202` with the bookmark reset to `PENDING`

### Collections

| Method | Path | Body |
| --- | --- | --- |
| `GET` | `/bookmark-collections` | — → `{ id, name, position, bookmarkCount, createdAt }[]` |
| `POST` | `/bookmark-collections` | `{ name (≤80), position? }` → `201`, `409 DUPLICATE_RESOURCE` |
| `PATCH` | `/bookmark-collections/:id` | `{ name?, position? }` |
| `DELETE` | `/bookmark-collections/:id` | — → `204` (bookmarks keep existing, detached) |

---

## Reminders

### `GET /reminders`

Query: `status?` (`PENDING|PROCESSING|SENT|FAILED|CANCELLED`), `targetType?`
(`TASK|BOOKMARK|STANDALONE`), `from?`/`to?` (ISO instants), `page?`, `limit?`.
Ordered by `scheduledAt` ascending.

`ReminderResponseDto`:

```json
{
  "id": "9fcf65bd-…",
  "title": "Smoke reminder",
  "targetType": "TASK",
  "targetId": "b4648fe7-…",
  "scheduledAt": "2026-11-19T04:08:00.000Z",
  "timezone": "Asia/Bangkok",
  "status": "FAILED",
  "lastError": "RESEND_API_KEY is not configured on this instance",
  "sentAt": null,
  "cancelledAt": null,
  "createdAt": "2026-11-19T04:07:15.000Z",
  "updatedAt": "2026-11-19T04:07:15.400Z"
}
```

### `POST /reminders`

```json
{
  "title": "Submit the application",
  "targetType": "TASK",
  "targetId": "b4648fe7-…",
  "scheduledAtLocal": "2026-02-01T09:30",
  "timezone": "Asia/Bangkok"
}
```

- `scheduledAtLocal` has no offset (`YYYY-MM-DDTHH:mm[:ss]`); the server resolves
  it with the IANA `timezone` and stores UTC in `scheduledAt`.
- `targetType: STANDALONE` must omit `targetId`; `TASK`/`BOOKMARK` require it and
  the target must exist in the workspace (`400 INVALID_REMINDER_TARGET`).
- Times in the past → `400 SCHEDULE_IN_PAST`; impossible dates → `400`.

### `PATCH /reminders/:id`

`{ title?, scheduledAtLocal?, timezone? }` — only `PENDING` reminders can be
edited (`409` otherwise). `scheduledAtLocal` and `timezone` must be sent
together (`400`). The queued job is superseded automatically.

### `DELETE /reminders/:id` → `204`, soft cancel (`status: "CANCELLED"`, history kept)

### `GET /reminders/:id/deliveries`

```json
[
  {
    "id": "…",
    "channelId": "…",
    "channelType": "EMAIL",
    "status": "FAILED",
    "attemptCount": 0,
    "lastError": "RESEND_API_KEY is not configured on this instance",
    "sentAt": null,
    "createdAt": "2026-11-19T04:08:00.100Z"
  }
]
```

`status`: `PENDING | SENT | FAILED | SKIPPED`.

---

## Notification channels

`NotificationChannelResponseDto`:
`{ id, type: "TELEGRAM"|"EMAIL", destination, enabled, verified, verifiedAt, createdAt }`

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| `GET` | `/notification-channels` | — | Destinations are decrypted for their owner |
| `POST` | `/notification-channels` | `{ type, chatId?, email? }` | `EMAIL` targets the account email and is verified immediately; `TELEGRAM` needs a numeric `chatId` and starts unverified |
| `PATCH` | `/notification-channels/:id` | `{ enabled?, chatId? }` | Changing `chatId` requires verifying the new chat |
| `DELETE` | `/notification-channels/:id` | — | `204` |
| `POST` | `/notification-channels/:id/test` | — | `200 { delivered, message? }`; needs a verified channel |
| `POST` | `/notification-channels/:id/verification` | — | Re-sends the 6-digit code |
| `POST` | `/notification-channels/:id/verify` | `{ code: "123456" }` | `400` with `details.attemptsLeft` on a wrong code; 5 attempts max |

Creating an unverified Telegram channel is not an error; it simply cannot receive
reminders until verified. `POST /notification-channels` returns `400
CHANNEL_NOT_CONFIGURED` when the account has no Telegram bot token (Settings) and
the instance has no `TELEGRAM_BOT_TOKEN`, and `400 CHANNEL_UNREACHABLE` when the
bot cannot message the chat (the usual cause is that the user never pressed Start
in the bot chat).

---

## Settings — delivery providers

The owner stores their own Resend API key (+ sender) and Telegram bot token here.
Values are encrypted at rest (AES-256-GCM) and never returned: only a
`••••abcd` hint and the credential source. Environment values
(`RESEND_API_KEY`, `MAIL_FROM`, `TELEGRAM_BOT_TOKEN`) are optional instance-wide
fallbacks, reported as `source: "instance"`.

`ProviderSettingsResponseDto`:

```json
{
  "email": {
    "configured": true,
    "hint": "••••5678",
    "source": "user",
    "from": "Owner <owner@example.com>"
  },
  "telegram": { "configured": true, "hint": "••••1234", "source": "user" }
}
```

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| `GET` | `/settings/providers` | — | Current status, hints and sources |
| `PUT` | `/settings/providers` | `{ email?: { apiKey?, from? }, telegram?: { botToken? } }` | Merges the provided fields; returns the new status |
| `DELETE` | `/settings/providers/:provider` | — | `email` or `telegram`; falls back to the instance values |
| `POST` | `/settings/providers/email/test` | — | Sends a test email to the owner address; `200 { delivered, message? }` |
| `POST` | `/settings/providers/telegram/test` | `{ chatId }` | Sends a test message with the resolved bot token |

Validation: Resend keys are at least 8 characters, `from` must be
`Name <email>` or a bare address, and the bot token must look like
`123456789:AA…`. A `PUT` with no fields is a no-op. Provider changes take effect
on the next delivery; no restart is needed.

---

## Search and dashboard

### `GET /search?q=&type=&limit=`

`type` ∈ `all|tasks|bookmarks` (default `all`), `limit` 1–50 (default 20).

```json
{
  "query": "vue",
  "tasks": [],
  "bookmarks": [
    {
      "id": "71329d25-…",
      "title": "Vue.js — Introduction",
      "url": "https://vuejs.org/guide/introduction.html",
      "faviconUrl": null,
      "snippet": "The official Vue 3 guide."
    }
  ]
}
```

### `GET /dashboard/summary`

```json
{
  "generatedAt": "2026-11-19T04:04:59.720Z",
  "timezone": "Asia/Bangkok",
  "counts": { "openTasks": 3, "overdueTasks": 0, "completedToday": 1, "bookmarks": 3, "pendingReminders": 0 },
  "today": [{ "id": "…", "title": "Draft the weekly plan", "boardId": "…", "columnId": "…", "priority": "HIGH", "dueAt": "2026-11-19T09:00:00.000Z", "isOverdue": false }],
  "overdue": [],
  "upcoming": [],
  "reminders": [{ "id": "…", "title": "Soon", "scheduledAt": "…", "timezone": "Asia/Bangkok", "targetType": "STANDALONE" }],
  "recentBookmarks": [{ "id": "…", "title": "Prisma documentation", "url": "https://www.prisma.io/docs", "faviconUrl": null, "createdAt": "…" }]
}
```

"Today" is the owner's local day in their configured `timezone`; `upcoming` is
the next 7 local days.

---

## Health

`GET /health/live` → `200 { "status": "ok", "uptimeSeconds": 12.3 }`
`GET /health/ready` → `200` when Postgres and Redis answer, else `503` with
`{ status: "error", info, error, details }`.

---

## Extensions to the frozen endpoint list

The blueprint freezes the initial contract; these additions are required by its
own acceptance criteria and are documented here for coordination:

| Addition | Why |
| --- | --- |
| `PATCH /auth/me` | Account settings (display name, timezone) |
| `POST /auth/setup`, `GET /auth/setup-status`, `POST /auth/login`, `POST /auth/password` | Owner decision: no external identity provider; a first-run install screen creates the local account, then email/password sign-in. See `docs/decisions/0011`. |
| `POST /auth/refresh` | Rotating opaque refresh token; the access session is short-lived |
| `GET/PUT/DELETE /settings/providers`, `POST …/email/test`, `…/telegram/test` | Per-account Resend and Telegram credentials instead of env-only configuration |
| `GET/POST/PATCH/DELETE /labels` | Labels are a must-ship feature; no way to manage them otherwise |
| `POST /notification-channels/:id/verify`, `/verification` | Explicit Telegram chat verification, so arbitrary chat ids never prove ownership |
| `DeliveryStatus.PENDING` | A claimed-but-unacknowledged delivery is needed for idempotent retries |

Everything else matches the frozen list, including response envelopes and the
`/api/v1` prefix.

---

## Frontend integration notes

```ts
// lib/api/http-client.ts — the API is called cross-origin in development
export const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api/v1',
  withCredentials: true,
  timeout: 15_000,
})
```

Set `VITE_API_URL=http://localhost:3002/api/v1` in the frontend `.env` for local
development. No proxy is needed: the API allows the origin listed in
`FRONTEND_URL` (CORS + CSRF), and cookies are sent because both ports are on the
same host (`localhost`).

- **Install / login**: call `GET /auth/setup-status` first. If `installed` is
  false, route to the install screen and submit `POST /auth/setup`; otherwise show
  the login form and submit `POST /auth/login`. Both answer with the profile and
  set the cookies, so on success just invalidate the auth query and continue.
  Never call these with Axios credentials in the URL — POST a JSON body.
- **Bootstrap**: `GET /auth/me`; `401` means unauthenticated, not an error page.
  The router guard should wait for this query before redirecting.
- **Refresh**: on a `401` from any request, call `POST /auth/refresh` **once**
  (guard against parallel retries with a shared promise), then replay the failed
  request. If refresh returns `401`, clear Query cache + Pinia and go to `/login`.
  Never store tokens yourself: both cookies are `HttpOnly`.
- **Logout**: `POST /auth/logout` (204), then clear Query cache and Pinia user
  state, then navigate to `/login`.
- **Errors**: the envelope gives you `code` for branching and `details` for form
  fields; `requestId` is handy in bug reports.
- **CORS/CSRF**: every browser origin that calls the API must be listed in the
  single `FRONTEND_URL` variable (comma separated).
- **Provider settings**: the Settings page reads `GET /settings/providers`
  (configured flags + hints) and writes `PUT /settings/providers`. Show
  `source: "instance"` as "using the server default" and `"none"` as
  "not configured".
- **Previews** are asynchronous: poll the bookmark (or invalidate its query) while
  `previewStatus === 'PENDING'`; render `MANUAL` and `FAILED` states explicitly.
- **Reminders** take the local value from a datetime picker (`YYYY-MM-DDTHH:mm`)
  plus the IANA zone; never convert to UTC on the client, the server owns DST
  disambiguation.
- **Drag and drop**: `POST /tasks/:id/move { columnId, index }` (0-based index in
  the target column). Apply it optimistically, then invalidate the task list.
