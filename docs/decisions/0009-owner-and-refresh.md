# 0009 — First-login owner and rotating opaque refresh tokens

Status: accepted (2026-11-19, owner decision) — the owner-identification part is superseded by [0011](0011-local-auth-install.md); the refresh-token design below still applies.

## Context

Two changes were requested after the initial implementation:

1. Stop using `OWNER_GOOGLE_SUB` and `OWNER_BOOTSTRAP_EMAIL` as an environment
   allowlist.
2. Add refresh tokens so a short access session can be renewed without sending
   the user back through Google.

The blueprint (§7) mandates server-side sessions and no browser-visible JWT; §2
says "Do not require JWT/refresh-token rotation for this MVP", which this owner
decision supersedes for the refresh part only.

## Decision

**Owner.** The first successful Google login provisions the owner and the
workspace. After that, the persisted `User.googleSub` is the only subject allowed
in; any other Google account is rejected with `OWNER_NOT_ALLOWED`. Concurrent
first logins are settled by the unique constraint: the loser re-reads the winner
and is refused unless it is the same subject.

**Refresh tokens.** A second `HttpOnly` cookie carries another 256-bit opaque
token with a 30-day hard family lifetime:

- Redis stores only `sha256(token)` plus `{ userId, familyId, expiresAt,
  familyExpiresAt }`;
- `POST /api/v1/auth/refresh` claims the token atomically (`DEL` returns 1),
  revokes the old session, issues a new session and rotates the refresh token
  inside the same family;
- rotated tokens leave a tombstone; replaying one after a 10-second concurrency
  grace window revokes the entire family (all descendants), so a stolen cookie
  cannot outlive a legitimate rotation;
- logout revokes the session and the family.

Access session defaults change to 24 h absolute / 2 h idle; the refresh family
defaults to 30 days (`REFRESH_TOKEN_TTL_DAYS`).

## Consequences

- No environment secret decides who the owner is; a fresh deployment is claimed
  by whoever signs in first. **The instance must not be public before that first
  login** — documented in the README, SECURITY and architecture docs.
- Refresh tokens are still opaque, `HttpOnly`, server-side and revocable; no JWT
  or token in browser storage, so the blueprint's session rules hold.
- A replay revokes the family: the user is asked to sign in again. That is the
  intended trade-off for detecting theft.
- The frontend needs one interceptor: on `401`, call `POST /auth/refresh` once
  and replay the request; a `401` from refresh means "go to login".

## Alternatives

- Keep the env allowlist: explicitly rejected by the owner.
- JWT access token + refresh token: contradicts §2/§7 (no client-visible auth
  material, revocation would need a denylist).
- Sliding session only (no refresh token): simpler, but the session then has a
  long lifetime, which is exactly what the owner wanted to avoid.
