# 0006 — Reminders: database as truth, BullMQ as acceleration, idempotent deliveries

Status: accepted (2026-11-19)

## Context

Reminders must survive restarts, fire once, retry transient failures, and never
duplicate a notification. They also have to be cancellable and reschedulable, and
a worker crash must not strand a reminder. The blueprint suggests "DB source of
truth plus a reconciliation scheduler or transactional outbox".

## Decision

- **Truth**: `Reminder` rows with `scheduledAt` (UTC), `timezone`, `status`
  (`PENDING → PROCESSING → SENT | FAILED`, plus `CANCELLED`) and `lastError`.
- **Acceleration**: BullMQ job `reminder:<id>:<scheduledAt ms>` with `attempts: 5`
  and exponential backoff. Deterministic ids make enqueueing idempotent and make
  a reschedule create a distinct job; the old job becomes stale.
- **Claim**: the worker atomically transitions `PENDING → PROCESSING` with an
  `updateMany` guard; whoever loses skips.
- **Idempotency**: one `NotificationDelivery` per `(reminder, channel)` with a
  unique `idempotencyKey`, created with `skipDuplicates`; `SENT` rows are never
  sent again, so a retried or replayed job cannot duplicate a message.
- **Failure policy**: transient provider errors keep the delivery `PENDING`, the
  reminder returns to `PENDING` and the job retries; on the last attempt the
  pending deliveries and the reminder become `FAILED` with a redacted reason.
  Permanent errors fail the delivery immediately.
- **Recovery**: the reconciliation scheduler releases `PROCESSING` reminders older
  than 15 minutes and re-queues pending reminders due in the next window on every
  tick and at startup.
- **No channels**: the reminder fails with a clear message instead of silently
  disappearing.

## Consequences

- Losing Redis loses only scheduling acceleration; the scheduler recovers.
- At-least-once job delivery is safe because delivery effects are idempotent.
- A `SENT` reminder with one failed channel is reported as `FAILED`; the owner
  sees exactly which channel failed in `/reminders/:id/deliveries`.

## Alternatives

- Redis-only delayed jobs: a Redis flush loses reminders permanently.
- A transactional outbox table: stronger exactly-once enqueue semantics, but the
  reconciliation scheduler gives the same recovery guarantee with fewer moving
  parts for a single-owner deployment.
- Sending from the API request: blocks requests and duplicates under retries.
