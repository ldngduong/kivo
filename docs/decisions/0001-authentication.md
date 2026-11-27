# 0001 — Google OIDC with hand-rolled flow and Redis sessions

Status: superseded by [0011](0011-local-auth-install.md) — Google OAuth was
removed in favour of a first-run install screen and local email/password login.
The session-store reasoning below still applies.

## Context

The MVP needs exactly one owner, Google OAuth 2.0 / OpenID Connect, a secure
server-side cookie session, and logout/revocation. The blueprint is explicit:

- opaque session id stored server-side in **Redis** with server-side expiry and
  revocation, no JWT, nothing auth-related in browser storage;
- state + PKCE, nonce, issuer/audience/signature validation, owner allowlisting;
- Google credentials only in the environment.

Nest 12 ships `@nestjs/authentication` (0.1.x), which covers sessions and OIDC.
Its session store is a database-shaped interface (`SessionStore`) and the package
API is still evolving; adopting it would mean writing adapters for its six store
interfaces and accepting a pre-1.0 API for the most security-sensitive part of
the product.

## Decision

Implement the flow directly:

- `GoogleOidcStrategy` builds the authorization URL (PKCE S256, state, nonce),
  exchanges the code server-to-server, and verifies the ID token with `jose`
  against Google's JWKS (`iss`, `aud`, `exp`, `RS256`, nonce in constant time).
- `OAuthStateService` keeps state/PKCE/nonce in a 10-minute HMAC-signed cookie,
  so the API stays stateless during login.
- `SessionService` stores `myworkspace:session:<sha256(token)>` in Redis with
  idle and absolute deadlines; the cookie carries 256 random bits.
- `resolveOwner` enforces the single-owner rule (persisted `googleSub` wins).

All of it is exercised end to end against a fake identity provider that performs
real signature and PKCE verification.

## Consequences

- ~300 lines to own and test, with no third-party session semantics to learn.
- The session model maps exactly to the requirement (Redis, TTL, revocation).
- If a first-party authentication package matures, `SessionService` and the guard
  are the only seams to swap.

## Alternatives

- `@nestjs/authentication` + custom stores: less code, but a 0.1.x API and a
  database-shaped session model that fights the Redis requirement.
- Passport (`passport-google-oauth20`): adds a dependency and session plumbing
  without removing any of the verification code.
- JWT in an HttpOnly cookie: rejected by the blueprint (no bearer tokens, no
  client-visible auth material, revocation would need a denylist anyway).
