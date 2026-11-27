# Security policy

MyWorkspace is a self-hosted, single-owner application. Security issues are
treated as bugs and fixed in the open.

## Reporting

Do not open a public issue for a vulnerability. Contact the repository owner
privately (or use GitHub's "Report a vulnerability" flow) with:

- affected endpoint/version,
- reproduction steps,
- impact,
- any suggested fix.

You should receive an acknowledgement within a few days.

## Supported versions

The `main` branch is the supported version; this is a personal project without
long-term support branches.

## Security model (summary)

| Area | Control |
| --- | --- |
| Authentication | First-run install creates the single owner (`POST /auth/setup`, SERIALIZABLE install lock); email + password sign-in with scrypt (N=2^16, random salt, parameters embedded for upgrades) |
| Owner restriction | Exactly one `User` row exists. The install endpoint refuses to run once it does (`409 INSTALL_COMPLETED`), so no second account can be created through the API |
| Sessions | 256-bit opaque token, only its SHA-256 hash stored in Redis, idle + absolute expiry, server-side revocation, `HttpOnly`/`SameSite=Lax`/`Secure`+`__Host-` where HTTPS permits |
| Refresh tokens | Separate `HttpOnly` opaque token, hashed in Redis, rotated on every use, family-wide revocation on replay, hard family expiry |
| CSRF | Nest's Fetch Metadata check plus `SameSite`; cross-origin dev origins must be explicitly trusted |
| Authorization | Every query scoped by the authenticated workspace; IDOR attempts return 404 and are covered by tests with a synthetic second account |
| Secrets at rest | Resend keys, Telegram bot tokens and channel destinations encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`); passwords stored only as scrypt hashes |
| SSRF | Allowlist of scheme/host, public-unicast-only resolution, connect-time re-validation, manual redirects, content-type/encoding/size/time limits |
| External content | Metadata parsed without executing scripts; text stripped, truncated and HTML-escaped on render; no `v-html` on untrusted data |
| Logging | Cookies, authorization headers and `set-cookie` redacted; delivery errors redacted and truncated; provider secrets never logged |
| Transport | Security headers (helmet defaults) on every response, HSTS in production |
| Rate limiting | Global per-IP ceiling; tighter limits on auth, refresh and external-fetch endpoints |

## Hardening checklist for self-hosting

1. Use HTTPS and set `COOKIE_SECURE=true`.
2. Generate a unique `APP_ENCRYPTION_KEY` value.
3. Keep the instance private (or behind your own access control) until you have
   completed the install screen and created the owner password.
4. Do not publish PostgreSQL or Redis ports; keep them on an internal network.
5. Run `prisma migrate deploy` as a controlled step and back up the database.
6. Prefer per-account Resend/Telegram credentials in Settings; leave the
   `RESEND_API_KEY`/`TELEGRAM_BOT_TOKEN` env fallbacks empty if you do not want a
   shared provider configuration.
7. Rotate any provider key that leaks; rotate `APP_ENCRYPTION_KEY` by re-entering
   provider credentials and creating channels again (old ciphertext becomes
   unreadable).
8. There is no password-reset email flow: if the owner forgets the password, reset
   it from the server (delete the `User` row and install again, or run the seed
   with a known password).

## Out of scope

- Vulnerabilities that require the attacker to already control the server or an
  authenticated session.
- Missing features (multi-user RBAC, 2FA) — the MVP is intentionally single-owner.
- Denial of service through the owner's own authenticated requests.
