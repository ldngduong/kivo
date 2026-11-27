# 0011 — Local email/password authentication with a first-run install step

Status: accepted (2026-11-19, owner decision)

## Context

The blueprint (§7) specifies Google OAuth 2.0 / OpenID Connect. After the
single-owner flow was implemented, the owner decided that a self-hosted,
one-person instance should not depend on an external identity provider at all:
run the app, get an install screen, create the account, then sign in with it.

This supersedes the authentication parts of ADRs
[0001](0001-authentication.md) and [0009](0009-owner-and-refresh.md); the session
and refresh-token design from 0009 is unchanged.

## Decision

**Install.** `GET /api/v1/auth/setup-status` is public and reports
`{ installed: boolean }`. While no `User` exists, `POST /api/v1/auth/setup`
creates the owner, workspace and default board, then sets the session and
refresh cookies. The existence check and the insert run in one `SERIALIZABLE`
transaction, so a concurrent install loses and gets `409 INSTALL_COMPLETED`
instead of creating a second account.

**Login.** `POST /api/v1/auth/login` takes `{ email, password }`. Emails are
normalised and unique; passwords are verified with scrypt. An unknown email and
a wrong password both verify against a dummy hash and return `401
INVALID_CREDENTIALS`, so timing does not disclose registered addresses.

**Passwords.** scrypt from `node:crypto` (`N=2^16, r=8, p=1`, ~64 MiB, random
16-byte salt) with the parameters embedded in the hash so they can be raised
later (`needsRehash()` upgrades on the next login). Minimum length 12.
`POST /api/v1/auth/password` rotates it after verifying the current password.

**Sessions.** Unchanged opaque Redis sessions plus the rotating refresh cookie;
no JWT, nothing in browser storage.

**Removed.** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`,
`GOOGLE_ISSUER`, the Google endpoint overrides, `AUTH_SECRET` (only used to sign
OAuth transaction cookies), the `jose` dependency, `GoogleOidcStrategy`,
`OAuthStateService`, the `/auth/google*` endpoints and the fake identity provider
used by tests.

**Schema.** `User.googleSub` and `User.avatarUrl` are dropped;
`User.passwordHash` is added (nullable only so the migration is safe on a
non-empty table — rows without a hash cannot log in).

## Consequences

- Deployment is simpler: no Google Cloud project, no OAuth client, no redirect
  URI to keep in sync. The install screen is the only first-run requirement.
- The security boundary moves to password strength and the install race guard.
  Rate limits: 30 setup attempts/min, 10 logins/min per IP.
- An existing Google-era database must be reset or have its `User` row removed:
  the local install refuses to run while a row without a password exists (the
  install returns `409`, and that account cannot sign in).
- Losing the password means losing the instance unless you reset it in the
  database (`prisma db seed` creates a known account, or delete the `User` row
  and install again).
- Future 2FA/passkeys can be added on top of the same session layer without
  touching the rest of the app.

## Alternatives

- Keep Google OAuth with an email/password fallback: two auth systems, more
  surface, and still an external dependency.
- Magic link via Resend: elegant, but couples sign-in to email deliverability
  and the provider credentials that may not exist yet at install time.
- HTTP basic auth at the reverse proxy: no per-account settings, no logout, no
  refresh, and it leaks credentials to every request.
