import type { Request } from 'express';

/** The authenticated owner, as attached to the request by the session guard. */
export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  preferredLocale: string;
  workspaceId: string;
}

/**
 * Server-side session record. The cookie holds the opaque token; Redis holds
 * this record keyed by the token's SHA-256 hash, so the raw token is never
 * persisted.
 */
export interface SessionRecord {
  /** SHA-256 hash of the cookie token; also the Redis key suffix. */
  id: string;
  userId: string;
  createdAt: string;
  lastActiveAt: string;
  /** Sliding idle expiry. */
  idleExpiresAt: string;
  /** Hard cap, independent of activity. */
  absoluteExpiresAt: string;
  /** Optional refresh-token family id for family-wide revocation on replay. */
  familyId?: string;
  userAgent?: string;
  ip?: string;
}

export interface PatContext {
  id: string;
  scopes: string[];
  defaultWorkspaceId: string | null;
}

export type RequestWithContext = Request & {
  id?: string;
  user?: SessionUser;
  session?: SessionRecord;
  pat?: PatContext;
};
