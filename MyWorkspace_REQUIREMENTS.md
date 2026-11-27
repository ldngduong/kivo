# MyWorkspace — Product Requirements & Engineering Blueprint

**Version:** 1.1  
**Purpose:** Production-minded, open-source, self-hostable personal productivity workspace; portfolio project demonstrating Vue 3 + NestJS.  
**Ownership:** Human developer owns frontend implementation and learning; AI coding agent owns backend implementation.  
**Principle:** A small, complete, tested product is preferable to an unfinished feature-rich platform.

## 1. Product scope

MyWorkspace unifies tasks, Kanban boards, bookmarks with previews, reminders, and a personal dashboard. Items should be linked: a bookmark can be attached to a task; a reminder can target a task or bookmark. All data is private to the owning account by default.

### MVP (must ship)
1. Single-owner local email/password authentication with a one-time first-run install step (`POST /api/v1/auth/setup`, optionally gated by `INSTALL_TOKEN`), secure server-side cookie session + rotating refresh token, logout, current-user endpoint and account settings. No public sign-up or external OAuth.
2. Multi-workspace personal productivity with boards and configurable columns; task CRUD, checklist items, priorities, due dates, cover images (Cloudflare R2), archiving, labels, drag/drop and persistent ordering.
3. Bookmark CRUD, collections, tags, metadata preview (Firecrawl + SSRF-protected HTML fallback), manual metadata override and failed-preview fallback.
4. Reminders linked to tasks/bookmarks or standalone; one-time scheduling, timezone-aware delivery via Resend email (and Telegram Bot backend support); delivery status and retries.
5. Global search for tasks/bookmarks, keyboard shortcut Ctrl/Cmd+K.
6. Docker Compose self-hosting, setup instructions, sample environment, health checks, tests and CI.

> **Scope updates:** Google OAuth 2.0 / OIDC was replaced by local auth (`docs/decisions/0011-local-auth-install.md`), and the standalone Dashboard summary view was dropped in favor of landing directly on the Tasks Board + Global Search.

### Post-MVP (do not block initial release)
- Daily/weekly calendar with time blocking.
- Quick notes with Markdown editor and autosave.
- Universal inbox and conversion into tasks/bookmarks/notes.
- Recurring tasks and reminders with explicit recurrence rules.
- Telegram commands to create and complete tasks.
- Browser extension, import/export, activity history, WebSocket multi-device sync.
- Optional AI summarization/classification, only after core product works.

### Out of scope for MVP
- Multi-tenant teams, multi-user registration, complex RBAC, billing, collaborative editing, microservices, additional OAuth providers, mobile apps, AI agents.
- Do not invent additional modules or infrastructure without explaining a concrete requirement.

## 2. Technology decisions

### Frontend
- Vue 3 + Vite + TypeScript (`strict: true`), Composition API, `<script setup lang="ts">`.
- Vue Router 4: file-defined route records and route guards.
- Pinia: non-sensitive authenticated-user/UI state only; no credentials or tokens in browser storage.
- TanStack Vue Query: server-state fetching, cache, mutations, invalidation and optimistic updates.
- Axios: centralized typed HTTP client with `withCredentials: true`; handle 401 by clearing user state and navigating to sign-in, not by reading tokens.
- VeeValidate + Zod + `@vee-validate/zod`: forms and client-side validation.
- Tailwind CSS + shadcn-vue (Reka UI primitives): accessible component foundation.
- `@vueuse/core`: selected composables (debounce, local storage, keyboard shortcuts).
- `@dnd-kit` is React-oriented: **do not use it**. Select a maintained Vue-compatible drag-and-drop library (e.g., `vue-draggable-plus` / SortableJS) after verifying compatibility.
- Lucide icons only where useful and accessible; avoid excessive iconography.
- Vitest + Vue Test Utils for unit/component tests; Playwright for critical E2E flows.
- ESLint + Prettier; npm scripts for lint, typecheck, test, build.
- Use `openapi-typescript` to generate API types from backend OpenAPI; do not hand-maintain duplicate API response types.

### Backend
- Node.js active LTS, NestJS, TypeScript strict mode.
- PostgreSQL + Prisma ORM; migrations checked into source control.
- Redis + BullMQ for asynchronous metadata extraction and reminder delivery.
- Google OAuth 2.0 / OpenID Connect handled entirely by NestJS; opaque session ID in Secure HttpOnly cookie, Redis-backed session store with server-side expiry/revocation. No password hashing, password login or browser-visible JWT in MVP.
- `class-validator` + `class-transformer` DTO validation; `@nestjs/swagger` for OpenAPI.
- SMTP via Nodemailer; Telegram Bot API via HTTP client.
- Pino structured logging; NestJS health endpoint, configuration validation, rate limiting.
- Jest + Supertest for unit/integration/E2E backend tests.
- Docker + Docker Compose for local and self-hosted deployment.

### Repository conventions
- `/frontend` and `/backend` are independent npm projects with separate `package.json`, `package-lock.json`, `.env.example`, tests, linting and builds.
- No Nx, Turborepo, pnpm workspaces, Yarn workspaces or shared build system.
- Root contains only docs, deployment/CI configuration and Compose files.
- API contracts are shared through generated OpenAPI types, not through importing backend source code into frontend.

## 3. Frontend directory structure (mandatory)

```text
frontend/
├── public/
├── src/
│   ├── app/
│   │   ├── App.vue
│   │   ├── main.ts
│   │   ├── providers/
│   │   │   └── query-client.ts
│   │   └── router/
│   │       ├── index.ts
│   │       ├── routes.ts
│   │       └── guards.ts
│   ├── assets/
│   │   └── styles/main.css
│   ├── components/
│   │   ├── ui/                 # shadcn-vue generated primitives; keep generic
│   │   ├── common/             # EmptyState, ErrorState, ConfirmDialog, PageHeader
│   │   └── layout/             # AppShell, Sidebar, Header, MobileNav
│   ├── features/
│   │   ├── auth/
│   │   │   ├── api/auth.api.ts
│   │   │   ├── components/GoogleSignInButton.vue
│   │   │   ├── composables/use-auth.ts
│   │   │   ├── queries/auth.queries.ts
│   │   │   ├── types/auth.types.ts
│   │   │   └── views/LoginView.vue
│   │   ├── dashboard/
│   │   │   ├── api/dashboard.api.ts
│   │   │   ├── components/
│   │   │   ├── queries/dashboard.queries.ts
│   │   │   └── views/DashboardView.vue
│   │   ├── tasks/
│   │   │   ├── api/tasks.api.ts
│   │   │   ├── components/
│   │   │   │   ├── TaskCard.vue
│   │   │   │   ├── TaskForm.vue
│   │   │   │   ├── TaskChecklist.vue
│   │   │   │   ├── BoardColumn.vue
│   │   │   │   └── KanbanBoard.vue
│   │   │   ├── composables/use-task-filters.ts
│   │   │   ├── queries/task.keys.ts
│   │   │   ├── queries/task.queries.ts
│   │   │   ├── mutations/task.mutations.ts
│   │   │   ├── schemas/task.schema.ts
│   │   │   ├── types/task.types.ts
│   │   │   ├── utils/task-order.ts
│   │   │   └── views/TasksView.vue
│   │   ├── bookmarks/
│   │   │   ├── api/bookmarks.api.ts
│   │   │   ├── components/
│   │   │   ├── queries/bookmark.queries.ts
│   │   │   ├── mutations/bookmark.mutations.ts
│   │   │   ├── schemas/bookmark.schema.ts
│   │   │   └── views/BookmarksView.vue
│   │   ├── reminders/
│   │   │   ├── api/reminders.api.ts
│   │   │   ├── components/
│   │   │   ├── queries/reminder.queries.ts
│   │   │   ├── mutations/reminder.mutations.ts
│   │   │   ├── schemas/reminder.schema.ts
│   │   │   └── views/RemindersView.vue
│   │   ├── search/
│   │   │   ├── components/CommandPalette.vue
│   │   │   ├── composables/use-command-palette.ts
│   │   │   └── queries/search.queries.ts
│   │   └── settings/
│   │       ├── components/
│   │       └── views/SettingsView.vue
│   ├── lib/
│   │   ├── api/
│   │   │   ├── http-client.ts
│   │   │   ├── api-error.ts
│   │   │   └── generated/schema.d.ts
│   │   ├── constants/
│   │   ├── utils/
│   │   └── date/
│   ├── stores/
│   │   ├── auth.store.ts
│   │   └── ui.store.ts
│   ├── composables/           # only truly cross-feature composables
│   ├── types/                 # only truly shared types
│   └── env.d.ts
├── tests/
│   ├── e2e/
│   └── fixtures/
├── .env.example
├── package.json
├── tsconfig.json
└── vite.config.ts
```

**Folder responsibilities:**
- `views/`: route-level composition and page layout, not raw HTTP calls or complex domain logic.
- `components/`: small presentational components; emit user intent rather than directly mutating global stores.
- `api/`: pure typed HTTP request functions; no `useQuery`, component state or UI notifications.
- `queries/`: TanStack Query keys and read hooks; query keys include every filter/identifier used by query functions.
- `mutations/`: write hooks, cache invalidation, optimistic update and rollback.
- `schemas/`: Zod form schemas, default values and form-specific transforms.
- `composables/`: reusable Vue reactive behavior (`ref`, `computed`, `watch`, lifecycle); do not use for generic pure functions.
- `utils/`: pure, testable functions with no Vue dependencies.
- `types/`: UI-only domain types; server DTOs come from generated OpenAPI types.
- `stores/`: only long-lived client state; **never duplicate API lists in Pinia**.
- `lib/`: infrastructure used by multiple features; feature-specific logic must stay in its feature.

**Naming rules:** Components PascalCase `.vue`; composables `use-*.ts`; files generally kebab-case; query/mutation modules use consistent `.queries.ts` / `.mutations.ts`; functions/variables camelCase; types PascalCase; constants UPPER_SNAKE_CASE only when truly immutable constants.

## 4. Backend directory structure (mandatory)

```text
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── config/
│   │   ├── env.schema.ts
│   │   └── configuration.ts
│   ├── common/
│   │   ├── decorators/
│   │   ├── filters/http-exception.filter.ts
│   │   ├── guards/
│   │   ├── interceptors/
│   │   ├── pipes/
│   │   ├── types/
│   │   └── utils/
│   ├── infrastructure/
│   │   ├── database/
│   │   │   ├── prisma.module.ts
│   │   │   └── prisma.service.ts
│   │   ├── queue/
│   │   │   ├── queue.module.ts
│   │   │   └── queue.constants.ts
│   │   ├── email/
│   │   └── telegram/
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.module.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── dto/
│   │   │   ├── strategies/
│   │   │   ├── guards/
│   │   │   └── tests/
│   │   ├── users/
│   │   ├── workspaces/
│   │   ├── boards/
│   │   ├── tasks/
│   │   │   ├── tasks.module.ts
│   │   │   ├── tasks.controller.ts
│   │   │   ├── tasks.service.ts
│   │   │   ├── tasks.repository.ts
│   │   │   ├── dto/
│   │   │   ├── policies/
│   │   │   └── tests/
│   │   ├── bookmarks/
│   │   │   ├── bookmarks.module.ts
│   │   │   ├── bookmarks.controller.ts
│   │   │   ├── bookmarks.service.ts
│   │   │   ├── bookmarks.repository.ts
│   │   │   ├── dto/
│   │   │   ├── metadata/
│   │   │   ├── processors/
│   │   │   └── tests/
│   │   ├── reminders/
│   │   │   ├── reminders.module.ts
│   │   │   ├── reminders.controller.ts
│   │   │   ├── reminders.service.ts
│   │   │   ├── reminders.repository.ts
│   │   │   ├── dto/
│   │   │   ├── processors/
│   │   │   └── tests/
│   │   ├── notifications/
│   │   ├── search/
│   │   └── health/
│   └── jobs/
│       ├── metadata.queue.ts
│       └── reminders.queue.ts
├── test/
│   ├── e2e/
│   └── fixtures/
├── .env.example
├── package.json
├── tsconfig.json
└── Dockerfile
```

**Backend boundaries:**
- Controllers: request parsing, validation, guards, HTTP status and Swagger annotations; no business rules.
- Services: orchestration and business rules; no HTTP-specific assumptions.
- Repositories: database queries, transaction access and pagination; no HTTP exceptions where avoidable.
- DTOs: separate create/update/query/response DTOs; never expose raw Prisma records containing secrets.
- Policies: ownership checks and permission rules.
- Processors: BullMQ job handlers; idempotent and safe to retry.
- Infrastructure adapters: Telegram, SMTP, Prisma and Redis integration; isolate third-party concerns.
- No large inline types, helpers, validators or unrelated functions inside controllers/services. Split by responsibility.
- No generic repository abstraction for every Prisma model unless it adds concrete value.

## 5. Data model (conceptual)

- `User`: id, googleSub (unique immutable Google subject), email (unique), displayName, avatarUrl nullable, timezone, createdAt, updatedAt. No passwordHash.
- `Session`: opaque random session identifier stored only as a hash or opaque key server-side in Redis, userId, createdAt, expiresAt, revokedAt/invalidated status, optional device metadata; do not persist raw session IDs in logs or browser-accessible storage.
- `Workspace`: id, ownerId, name, createdAt; one default workspace per user in MVP.
- `Board`: id, workspaceId, name, position.
- `BoardColumn`: id, boardId, name, position.
- `Task`: id, workspaceId, boardId, columnId, title, description, priority, position, dueAt nullable, completedAt nullable, createdAt, updatedAt.
- `ChecklistItem`: id, taskId, text, completed, position.
- `Label`: id, workspaceId, name, color; `TaskLabel` join table.
- `Bookmark`: id, workspaceId, url, title, description, imageUrl, faviconUrl, previewStatus, collectionId nullable, createdAt, updatedAt.
- `BookmarkCollection`: id, workspaceId, name, position; `BookmarkTag` join table (or unified tag relation with explicit constraints).
- `TaskBookmark`: taskId, bookmarkId; unique composite key.
- `Reminder`: id, workspaceId, title, targetType, targetId nullable, scheduledAt (UTC), timezone, status, createdAt, updatedAt, cancelledAt nullable.
- `NotificationChannel`: id, userId, type (telegram/email), encrypted configuration or verified destination, enabled, verifiedAt.
- `NotificationDelivery`: id, reminderId, channelId, idempotencyKey unique, status, attemptCount, lastError, sentAt.

Use UUID or UUIDv7 consistently. Index owner/workspace scoping, due dates, reminder status/schedule, task column/order and bookmark search fields. Store instants in UTC and user IANA timezone separately. Apply cascading deletes intentionally and document them. Use DB constraints and transactions for consistency.

## 6. REST API contract (v1)

Prefix: `/api/v1`; JSON request/response. Document all endpoints in OpenAPI. Authenticate private endpoints. Always scope queries to authenticated user's workspace, not only client-supplied IDs.

| Area | Endpoints |
|---|---|
| Auth | `GET /auth/google`, `GET /auth/google/callback`, `GET /auth/me`, `POST /auth/logout` |
| Workspaces | `GET /workspaces/current` |
| Boards | `GET /boards`, `POST /boards`, `PATCH /boards/:id`, `DELETE /boards/:id` |
| Columns | `POST /boards/:id/columns`, `PATCH /columns/:id`, `DELETE /columns/:id`, `POST /columns/reorder` |
| Tasks | `GET /tasks?boardId=&status=&search=&page=&limit=`, `POST /tasks`, `GET /tasks/:id`, `PATCH /tasks/:id`, `DELETE /tasks/:id`, `POST /tasks/:id/move` |
| Checklists | `POST /tasks/:id/checklist`, `PATCH /checklist-items/:id`, `DELETE /checklist-items/:id` |
| Bookmarks | `GET /bookmarks`, `POST /bookmarks`, `GET /bookmarks/:id`, `PATCH /bookmarks/:id`, `DELETE /bookmarks/:id`, `POST /bookmarks/:id/refresh-preview` |
| Collections | `GET /bookmark-collections`, `POST /bookmark-collections`, `PATCH /bookmark-collections/:id`, `DELETE /bookmark-collections/:id` |
| Reminders | `GET /reminders`, `POST /reminders`, `PATCH /reminders/:id`, `DELETE /reminders/:id`, `GET /reminders/:id/deliveries` |
| Channels | `GET /notification-channels`, `POST /notification-channels`, `PATCH /notification-channels/:id`, `DELETE /notification-channels/:id`, `POST /notification-channels/:id/test` |
| Dashboard/Search | `GET /dashboard/summary`, `GET /search?q=&type=&limit=` |
| Health | `GET /health/live`, `GET /health/ready` |

**Response standards:**
- Choose one consistent pagination format: `{ data: T[], meta: { page, limit, total, totalPages } }`.
- Single-item responses are typed JSON objects; do not wrap inconsistently.
- Errors use consistent `{ statusCode, code, message, details?, requestId }` without leaking secrets.
- Correct status codes (201 created, 204 deletion, 400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 429 throttled).
- Publish an OpenAPI JSON document and generate frontend API types from it.
- Freeze the initial endpoints and DTO shapes before parallel implementation; contract changes require explicit coordination.

## 7. Authentication and security — mandatory single-owner Google OAuth

### Product and ownership model
- MVP is **self-hosted single-user**, not a hosted SaaS. No public registration, invitation flow, organization management, billing or tenant switching.
- The instance owner is configured using `OWNER_GOOGLE_SUB` (preferred stable Google subject ID); optionally use an explicitly verified allowlisted email only for initial bootstrap, then persist and pin the subject ID. Never grant access based solely on an unverified email or email domain.
- The first successful authorized Google login provisions the owner `User` and default `Workspace`. All subsequent logins must match that same owner identity. Other Google accounts are rejected without creating users.
- Retain `userId` / `workspaceId` on domain entities and enforce owner scoping; do not hardcode an ID or accept arbitrary owner IDs from clients. This permits a future multi-user migration without implementing it now.

### OAuth flow and endpoints (prefix `/api/v1`)
1. Frontend `GoogleSignInButton.vue` navigates the browser to `GET /api/v1/auth/google` (top-level redirect, not Axios JSON login).
2. NestJS initiates Google OAuth 2.0 / OpenID Connect Authorization Code flow with state and PKCE where supported; validate state, nonce if used, token issuer/audience/signature/expiry and Google `sub`.
3. `GET /api/v1/auth/google/callback` validates the owner allowlist, provisions the owner on first login, creates an opaque server-side session and sets an HttpOnly cookie; then redirects to the frontend app.
4. Frontend calls `GET /api/v1/auth/me` on startup using Axios `withCredentials: true` to recover the current profile. A 401 means unauthenticated, not a reason to read/refresh a client-side token.
5. `POST /api/v1/auth/logout` invalidates the server session, clears the cookie and returns success. Frontend clears auth-related Query/Pinia state.

### Session and browser security
- Prefer a cryptographically random **opaque session ID** with Redis-backed sessions and a server-side TTL, revocation, session expiry and logout. Do not require JWT/refresh-token rotation for this MVP.
- Cookie attributes: `HttpOnly`, `Secure` in production, explicit `SameSite=Lax` or `Strict` for same-site deployment, suitable `Path`, no overly broad `Domain`; use `__Host-` prefix where deployment permits.
- **Never store access tokens, refresh tokens, session IDs or auth credentials in `localStorage`, `sessionStorage`, IndexedDB or Pinia.** Browser JavaScript must not read the session cookie. Pinia may hold only a non-sensitive user profile and UI auth status; Vue Query may cache `/auth/me`.
- Use same-origin deployment (`/` frontend, `/api` NestJS) by default. Configure Axios `withCredentials: true`; if development uses different origins, configure explicit CORS origins and credential support, never wildcard CORS with credentials.
- Protect all state-changing endpoints from CSRF using an appropriate combination of Origin/Referer validation, CSRF tokens where required, and SameSite cookies. SameSite alone is not a universal CSRF defense.
- Protect OAuth callback against login CSRF; ensure state/PKCE values are short-lived and validated. No OAuth secrets or Google access/ID tokens are exposed to frontend.
- Google OAuth credentials are supplied via environment variables (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`), with a documented redirect URI for self-hosting. Never commit secrets.
- Rate-limit sensitive auth and external-fetch endpoints. Do not log cookies, tokens, Google credentials, SMTP secrets or Telegram bot secrets.
- Every resource read/write checks owner scope; test cross-user/IDOR attempts using synthetic unauthorized identities even though MVP admits one owner.

### Other security requirements
- Bookmark preview fetching must protect against SSRF: only HTTP(S), reject private/loopback/link-local/reserved addresses (IPv4/IPv6), validate DNS resolution and each redirect, enforce safe network egress, timeouts, size limits and HTML-only metadata extraction.
- Escape/sanitize rich content and external metadata. Avoid rendering untrusted HTML with `v-html`.
- Secrets come from environment/config and must never be committed.

## 8. Reminder and notification reliability

- User picks local date/time and IANA timezone; API stores resolved UTC instant and timezone.
- Create/update/cancel reminder atomically with persisted state; queue scheduling must recover after crashes. Prefer DB source of truth plus a reconciliation scheduler or transactional outbox pattern rather than relying solely on a delayed Redis job.
- Workers must verify reminder is active and due before sending; prevent duplicate sends via unique idempotency keys and DB state transitions.
- Retry transient errors with bounded exponential backoff; do not retry permanent errors indefinitely.
- Delivery records capture channel, status, attempts and last failure reason (redacted).
- Telegram: explicit chat linking/verification, bot token stored server-side; never accept arbitrary chat IDs as proof of ownership.
- Email: verified address/destination, configured SMTP provider, bounded sending rate.
- Support disabled/unconfigured channels gracefully; show clear UI status.
- Reminder creation, cancellation and timezone edge cases (including DST) require tests.

## 9. Frontend implementation cookbook (follow in order)

### Step 1 — Bootstrap
1. Create Vue + Vite + TypeScript app using npm.
2. Enable strict TypeScript, ESLint, Prettier, aliases (`@/`), Vue Router and Pinia.
3. Configure Tailwind and shadcn-vue; establish typography, spacing, color tokens and responsive layout.
4. Set up TanStack Query plugin in `app/providers/query-client.ts` and Axios client in `lib/api/http-client.ts`.
5. Add route skeletons and app shell before feature logic.

### Step 2 — Build each feature vertically
For every feature, implement in this order:
1. Review backend OpenAPI DTOs and endpoint examples.
2. Define Zod form schema and form defaults in `schemas/`.
3. Implement typed Axios functions in `api/`.
4. Implement TanStack Query keys and read hooks in `queries/`.
5. Implement mutation hooks, invalidation and rollback in `mutations/`.
6. Implement small UI components in `components/`.
7. Compose them in a route-level `views/` component.
8. Add loading, error, empty, success and permission states.
9. Add unit/component tests and verify keyboard/mobile behavior.

### Step 3 — Concrete reference example: Tasks

`features/tasks/api/tasks.api.ts`:
```ts
import { http } from '@/lib/api/http-client'
import type { TaskDto, CreateTaskInput } from '../types/task.types'

export async function listTasks(boardId: string): Promise<TaskDto[]> {
  const { data } = await http.get<TaskDto[]>('/tasks', { params: { boardId } })
  return data
}

export async function createTask(input: CreateTaskInput): Promise<TaskDto> {
  const { data } = await http.post<TaskDto>('/tasks', input)
  return data
}
```
> The `TaskDto` type and the array response above are teaching placeholders. In production, derive DTOs from generated OpenAPI types and use the agreed paginated API response.

`features/tasks/queries/task.keys.ts`:
```ts
export const taskKeys = {
  all: ['tasks'] as const,
  lists: () => [...taskKeys.all, 'list'] as const,
  list: (boardId: string) => [...taskKeys.lists(), { boardId }] as const,
}
```

`features/tasks/queries/task.queries.ts`:
```ts
import { useQuery } from '@tanstack/vue-query'
import { computed, type Ref } from 'vue'
import { listTasks } from '../api/tasks.api'
import { taskKeys } from './task.keys'

export function useTasks(boardId: Ref<string>) {
  return useQuery({
    queryKey: computed(() => taskKeys.list(boardId.value)),
    queryFn: () => listTasks(boardId.value),
    enabled: computed(() => Boolean(boardId.value)),
  })
}
```

`features/tasks/mutations/task.mutations.ts`:
```ts
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { createTask } from '../api/tasks.api'
import { taskKeys } from '../queries/task.keys'

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createTask,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskKeys.lists() }),
  })
}
```

`features/tasks/schemas/task.schema.ts`:
```ts
import { z } from 'zod'

export const taskFormSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  description: z.string().max(5000).default(''),
})

export type TaskFormValues = z.infer<typeof taskFormSchema>
```

`features/tasks/components/TaskForm.vue`:
```vue
<script setup lang="ts">
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { taskFormSchema } from '../schemas/task.schema'

const emit = defineEmits<{
  submit: [values: { title: string; description: string }]
}>()

const { defineField, errors, handleSubmit, isSubmitting } = useForm({
  validationSchema: toTypedSchema(taskFormSchema),
  initialValues: { title: '', description: '' },
})

const [title, titleAttrs] = defineField('title')
const [description, descriptionAttrs] = defineField('description')
const onSubmit = handleSubmit((values) => emit('submit', values))
</script>

<template>
  <form @submit.prevent="onSubmit">
    <label for="task-title">Title</label>
    <input id="task-title" v-model="title" v-bind="titleAttrs" />
    <p v-if="errors.title" role="alert">{{ errors.title }}</p>

    <label for="task-description">Description</label>
    <textarea id="task-description" v-model="description" v-bind="descriptionAttrs" />

    <button type="submit" :disabled="isSubmitting">Create task</button>
  </form>
</template>
```

The example intentionally uses native inputs to teach form fundamentals; replace with accessible shadcn-vue primitives once the data flow is understood. The view owns the mutation call and passes a submit handler; the form emits validated values.

### Auth implementation reference for Vue beginners

`features/auth/api/auth.api.ts`:

```ts
import { httpClient } from '@/lib/api/http-client'

export interface CurrentUser {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const { data } = await httpClient.get<CurrentUser>('/auth/me')
  return data
}

export async function logout(): Promise<void> {
  await httpClient.post('/auth/logout')
}

export function beginGoogleLogin(): void {
  window.location.assign('/api/v1/auth/google')
}
```

`lib/api/http-client.ts`:

```ts
import axios from 'axios'

export const httpClient = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  timeout: 15_000,
})
```

`features/auth/queries/auth.queries.ts` (create this file):

```ts
import { useQuery } from '@tanstack/vue-query'
import { getCurrentUser } from '../api/auth.api'

export const authQueryKey = ['auth', 'me'] as const

export function useCurrentUser() {
  return useQuery({
    queryKey: authQueryKey,
    queryFn: getCurrentUser,
    retry: false,
    staleTime: 60_000,
  })
}
```

- Login view displays a Google sign-in button, not email/password inputs.
- Router guard waits for initial `/auth/me` request before deciding whether to redirect; avoid redirect loops on login/callback pages.
- Handle 401 as unauthenticated; handle network failures separately. On logout, invalidate the server session, clear Query cache and reset profile state.
- In development with separate Vite/NestJS ports, configure a Vite `/api` proxy so OAuth redirects and cookies can be tested through a consistent origin.

### Frontend state rules
- `ref` for primitive/local mutable state; `reactive` for cohesive local objects; `computed` for derived state.
- `watch` for genuine side effects, not routine API fetching already managed by Vue Query.
- Pinia only for auth/session and app-wide UI state; no duplicated server cache.
- Query keys include all reactive query inputs. Avoid stale closures.
- Prefer explicit props and emits; do not overuse global stores or event buses.
- Use route query parameters for shareable filters/search/pagination.
- Use `AbortSignal` where applicable; debounce search and avoid racing requests.
- Clean up listeners, intervals and subscriptions; avoid unnecessary deep watchers.

## 10. Backend AI agent implementation contract

**AI owns backend code; human owns frontend code.** The agent must not modify frontend files unless explicitly asked.

1. Read this blueprint, produce a short implementation plan and endpoint/DTO proposal before coding.
2. Implement backend in small vertical slices: config/database → auth → boards/tasks → bookmarks → reminders/channels → search/dashboard → deployment.
3. Keep controllers thin and use services/repositories/DTOs/policies with explicit boundaries.
4. Separate each DTO, helper, type, policy, adapter and processor into appropriately named files. No giant god files.
5. Implement Prisma migrations and seed data. Never use `db push` as a substitute for versioned production migrations.
6. Expose Swagger/OpenAPI and representative request/response examples; keep it consistent with generated frontend types.
7. Add tests for authentication, ownership, task moves, bookmark SSRF protections, reminder scheduling and idempotent delivery.
8. Run lint, typecheck, tests and build after each slice; fix failures before reporting completion.
9. Do not fabricate success. Report exact commands run, results, remaining limitations and any assumptions.
10. No placeholder business logic, mock API responses or silent TODOs in shipped MVP paths.
11. Never hardcode credentials; provide `.env.example` with descriptions.
12. Ask before introducing a major dependency or changing an agreed API contract.

### Backend deliverables for each feature
- Source code + migrations (if schema changed).
- DTOs and OpenAPI endpoint definitions.
- At least one successful and one failing request example.
- Unit/integration tests and test results.
- Short frontend integration note: endpoint, auth requirement, payload, response, errors.

## 11. UI/UX rules

- Clean, restrained, elegant interface; light/dark themes, strong typography and spacing.
- Avoid gratuitous gradients, glowing cards, excessive shadows, decorative icons, forced uppercase headings and vague AI-generated marketing copy.
- Product copy should be human-readable and task-oriented, not implementation jargon.
- Desktop-first workspace, but responsive and usable on mobile.
- Keyboard navigation, visible focus rings, accessible labels, dialog focus management and reduced-motion support.
- Consistent skeleton/loading, empty, error, offline and confirmation states.
- Avoid destructive operations without confirmation or undo.
- Design components based on actual user tasks; no generic dashboard filler charts.

## 12. Deployment and operations

Root:
```text
my-workspace/
├── frontend/
├── backend/
├── deploy/
│   ├── nginx/
│   └── scripts/
├── docs/
│   ├── architecture.md
│   ├── api-contract.md
│   ├── decisions/
│   └── screenshots/
├── .github/workflows/
│   ├── frontend-ci.yml
│   └── backend-ci.yml
├── compose.yml
├── .env.example
├── README.md
├── CONTRIBUTING.md
├── LICENSE
└── SECURITY.md
```

- Compose services: frontend static build served by web server, NestJS API, PostgreSQL, Redis; optional separate worker process once needed.
- Same-origin reverse proxy recommended: `/` → frontend, `/api` → NestJS; avoid cross-origin cookie complexity.
- Production env validation, restart policies, readiness checks and persistent database volumes.
- Database migrations as a controlled deployment step; never auto-reset production data.
- Document backups/restores, upgrade procedure, SMTP/Telegram configuration, resource needs and failure recovery.
- CI: npm ci, lint, typecheck, unit tests, build; backend integration tests with ephemeral Postgres/Redis.
- Public demo must not expose the owner instance or include hardcoded test credentials. Use a separate isolated demo instance or a recorded walkthrough if public Google sign-in is impractical.

## 13. Acceptance criteria

### Frontend
- No TypeScript errors, lint errors or build failures.
- Route guards and `/auth/me` cookie-based session restore work across refresh; no credentials are stored in browser storage.
- Task CRUD and board reorder persist and show correct rollback/error states.
- Forms display validation errors and prevent duplicate submissions.
- Search works with keyboard and mobile layout; loading/empty/error states exist.
- Critical flows tested in Playwright: Google login (mocked provider in CI), create task, move task, save bookmark, schedule reminder.

### Backend
- All private resources are scoped to authenticated user; IDOR tests pass.
- Google OAuth state/owner restriction, server-side session expiry, cookie settings, `/auth/me` bootstrap, CSRF protection and logout revocation are tested.
- Bookmark preview handles malformed, unreachable and malicious URLs safely.
- Reminders survive restarts and do not send duplicate notifications on retry.
- All API responses match OpenAPI; database migrations apply to empty DB.
- Health/readiness endpoints and structured logs function.

### Release
- `docker compose up -d` starts all required services with documented configuration.
- README explains features, stack, architecture, screenshots, setup and limitations.
- At least one end-to-end demo workflow: save link → attach to task → schedule reminder → receive Telegram/email notification.
- No credentials or private data in repository or logs.

## 14. Recommended execution sequence

**Week 1:** Backend agent: auth + DB + OpenAPI; human: Vue shell, router, Pinia, Google sign-in button, `/auth/me` Query/Axios setup.  
**Week 2:** Backend agent: boards/tasks; human: task CRUD, Kanban, optimistic updates, tests. **Start applying once this slice is polished and demoable.**  
**Week 3:** Backend agent: bookmarks and secure metadata extraction; human: bookmarks, preview cards, search.  
**Week 4:** Backend agent: BullMQ reminders + channels; human: reminder forms, dashboard, settings; joint integration and Docker deployment.

Timeline is a planning target, not a guarantee. Prioritize a complete auth + Kanban demo over rushing all modules.

## 15. Definition of done for every task

A task is done only when: requirements are met; code follows folder boundaries; typing and validation are complete; loading/error/empty states are handled where relevant; authorization is enforced; tests are added/updated; lint/typecheck/build pass; docs/API contract are updated; no secrets or unrelated changes are introduced.
