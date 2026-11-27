# 0005 — SSRF-safe bookmark preview fetching

Status: accepted (2026-11-19)

## Context

Bookmark previews fetch arbitrary user-supplied URLs from inside the deployment's
network. That is a textbook SSRF sink: private ranges, cloud metadata endpoints,
redirect chains, DNS rebinding, oversized bodies, compressed payloads and
non-HTML content are all attack vectors. The blueprint dedicates a security
paragraph to it.

## Decision

A dedicated fetch path (`modules/bookmarks/metadata/`) that never uses `fetch`
with automatic redirects:

1. **Shape validation** — absolute `http(s)`, no embedded credentials, blocked
   hostnames (`localhost`, `*.localhost`, `*.local`, `*.internal`,
   `metadata.google.internal`, …).
2. **Address validation** — resolve the hostname and require every address to be
   public unicast (`ipaddr.js` ranges: reject `private`, `loopback`, `linkLocal`,
   `uniqueLocal`, `carrierGradeNat`, `multicast`, `reserved`, `unspecified`, and
   unwrap IPv4-mapped IPv6). This runs before connecting *and* inside the
   socket's `lookup` hook, because `net.connect` skips DNS for IP literals and
   because a rebinding attacker could otherwise answer differently the second
   time.
3. **Manual redirects** — at most `BOOKMARK_FETCH_MAX_REDIRECTS` hops, each
   re-validated; HTTPS → HTTP downgrade refused.
4. **Content limits** — `identity` encoding only, `text/html`/`xhtml` only, a
   total timeout, and a hard byte cap enforced while streaming.
5. **Extraction** — `cheerio` parses the HTML; scripts are never executed, text is
   stripped of control characters, collapsed, truncated and escaped at render
   time. Relative image/favicon URLs are resolved against the final URL and must
   be http(s).
6. **Async + idempotent** — extraction runs in BullMQ, re-reads the bookmark,
   skips unless it is still `PENDING` for the same URL, and writes through a
   conditional update so manual edits are never clobbered. Transient errors retry
   with bounded exponential backoff; permanent ones fail the preview immediately
   with a redacted reason.

## Consequences

- No internal service can be reached, probed or timed through previews.
- Some legitimate intranet/firewalled bookmarks cannot be previewed (by design;
  the bookmark itself is still saved and the failure is visible).
- Sites that require JavaScript rendering or send gzip unsolicited show a clear
  failure instead of a broken preview.

## Alternatives

- `fetch` with `redirect: 'manual'` and an allowlist: still vulnerable to IP
  literals and DNS rebinding unless a custom agent/lookup is used.
- Relying on a sandboxed browser service: far more infrastructure than the MVP
  needs and a larger attack surface.
