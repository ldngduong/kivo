# 0007 — Small, documented additions to the frozen API contract

Status: accepted (2026-11-19) — requires frontend coordination

## Context

The blueprint freezes the initial endpoint list and asks for explicit
coordination before changing it. While implementing the backend, four gaps
appeared that the blueprint's own acceptance criteria require:

1. account settings are a must-ship feature, but the list only has `GET
   /auth/me`;
2. labels are a must-ship task feature, but there is no way to create or list
   them outside a task payload;
3. Telegram requires "explicit chat linking/verification", but the channel list
   only has CRUD + `test`;
4. the `NotificationDelivery` model needs a state for "claimed, not yet
   acknowledged" to make retries idempotent.

## Decision

Add, and document in `docs/api-contract.md`:

- `PATCH /api/v1/auth/me` — update `displayName` and `timezone`;
- `GET|POST|PATCH|DELETE /api/v1/labels` — label management;
- `POST /api/v1/notification-channels/:id/verify` and `/verification` — submit or
  resend the Telegram verification code;
- `DeliveryStatus.PENDING` in the Prisma enum (additive migration).

No existing path, payload shape or response envelope changed.

## Consequences

- The frontend needs these endpoints for the settings page, the label picker and
  the channel verification flow.
- The OpenAPI document is the single source of truth; regenerate types after
  pulling.
- Any future contract change should follow the same pattern: additive, documented,
  and announced in the API contract changelog.

## Alternatives

- Smuggling labels into task payloads only: makes the label picker impossible.
- Using `PATCH /notification-channels/:id` with a `verificationCode` field:
  keeps the route list but overloads a resource update with an action.
