# 0010 — Per-account delivery provider credentials

Status: accepted (2026-11-19, owner decision)

## Context

Resend and Telegram were configured only through environment variables
(`RESEND_API_KEY`, `MAIL_FROM`, `TELEGRAM_BOT_TOKEN`). The owner asked to be able
to configure both **in the user settings** of the app, so credentials belong to
the account and can be changed without redeploying.

## Decision

Add `UserProviderSettings` (1:1 with `User`) with
`resendApiKeyEncrypted`, `mailFrom` and `telegramBotTokenEncrypted`, all encrypted
with AES-256-GCM using `APP_ENCRYPTION_KEY`.

- `ProviderConfigService` resolves credentials at send time:
  **account value → instance environment fallback → not configured**.
- `GET/PUT/DELETE /api/v1/settings/providers` manage them; responses expose only
  `configured`, a `••••abcd` hint and `source: user | instance | none`. Secrets
  are never returned, logged or stored in plaintext.
- `POST /settings/providers/email/test` and `…/telegram/test` verify a
  configuration without creating a reminder.
- `NotificationDispatcher` and the reminder worker resolve credentials per
  reminder owner, so a key rotation takes effect on the next delivery.
- The environment variables remain optional fallbacks for a self-hoster who
  prefers one shared configuration; leaving them empty forces per-account setup.

## Consequences

- Provider changes are immediate and per account; no restart, no redeploy.
- `APP_ENCRYPTION_KEY` becomes load-bearing for provider credentials too: rotating
  it requires re-entering the keys (the old ciphertext becomes unreadable and the
  service logs a warning, falling back to the instance values if present).
- The settings page needs the new endpoints; the API contract documents them.
- Tests cover the storage (ciphertext, hint), the fallback, the validation and
  the isolation between accounts.

## Alternatives

- Env-only configuration (original): rejected by the owner; painful for
  self-hosters and impossible for multiple accounts later.
- Store credentials per notification channel: duplicates the secret for every
  chat and still leaves the bot token global.
- Return the full secret to the UI: rejected — the UI only needs to know whether
  a value exists and which one it is (hint).
