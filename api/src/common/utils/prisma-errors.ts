/**
 * Prisma error helpers. Duck-typed on purpose: the generated client is the only
 * place Prisma's error classes live, and repositories should not need to import
 * them just to translate a failure.
 */

function knownRequestError(
  error: unknown,
): { code?: string; name?: string } | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const candidate = error as { code?: unknown; name?: unknown };
  if (typeof candidate.code !== 'string') {
    return null;
  }
  return {
    code: candidate.code,
    name: typeof candidate.name === 'string' ? candidate.name : undefined,
  };
}

/** P2025: the record the statement targeted does not exist. */
export function isRecordNotFound(error: unknown): boolean {
  return knownRequestError(error)?.code === 'P2025';
}

/** P2002: a unique constraint was violated. */
export function isUniqueConstraintViolation(error: unknown): boolean {
  return knownRequestError(error)?.code === 'P2002';
}

/** P2003: a foreign key constraint was violated. */
export function isForeignKeyViolation(error: unknown): boolean {
  return knownRequestError(error)?.code === 'P2003';
}

/** P2034: the transaction hit a write conflict or deadlock and can be retried. */
export function isWriteConflict(error: unknown): boolean {
  return knownRequestError(error)?.code === 'P2034';
}
