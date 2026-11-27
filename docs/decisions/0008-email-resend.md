# 0008 — Email delivery through Resend instead of SMTP/Nodemailer

Status: accepted (2026-11-19, owner decision)

## Context

The blueprint (§2, §8) specifies "SMTP via Nodemailer" for reminder email. The
repository owner asked for **Resend** (https://resend.com) as the email provider.

## Decision

Deliver reminder and test emails through the Resend HTTP API
(`POST https://api.resend.com/emails`) with a thin `EmailService` adapter:

- `RESEND_API_KEY` enables the channel; without it email is disabled and a
  reminder that needs email fails with a clear, visible reason;
- `MAIL_FROM` sets the sender (default `MyWorkspace <onboarding@resend.dev>`,
  which only delivers to the Resend account owner — a verified domain is
  required for real recipients);
- `RESEND_API_BASE_URL` allows a proxy or the test double;
- 429/5xx/network failures are transient (retried by the reminder worker),
  4xx (bad key, unverified domain, invalid payload) are permanent;
- the adapter is still isolated behind `EmailService`, and
  `NotificationDispatcher` is unaware of the provider.

`nodemailer` and `@types/nodemailer` are removed.

## Consequences

- One HTTPS call per email; no SMTP connection pool, no SMTP credentials, and
  deliverability/bounce handling is delegated to Resend.
- Self-hosters need a Resend account and a verified domain (or may keep email
  disabled and use Telegram only).
- The rest of the system (channels, verified destination, idempotent deliveries,
  retries, delivery history) is unchanged, and the adapter can be swapped again
  without touching the reminder pipeline.

## Alternatives

- Keep Nodemailer SMTP: works with any provider, but the owner explicitly asked
  for Resend.
- `@nestjs/mail` + Resend transport: an extra Nest abstraction for a single
  HTTP endpoint.
