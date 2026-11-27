import type { Prisma } from '../../generated/prisma/client.js';
import { isWriteConflict } from './prisma-errors.js';

const DEFAULT_ATTEMPTS = 3;

/**
 * Runs a transaction at SERIALIZABLE isolation and retries it on a write
 * conflict (P2034). Ordering operations (task moves, column reorders) read the
 * current order and rewrite positions, so they must not interleave.
 */
export async function runSerializable<T>(
  prisma: {
    $transaction: (
      fn: (tx: Prisma.TransactionClient) => Promise<T>,
      options: { isolationLevel: 'Serializable' },
    ) => Promise<T>;
  },
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  attempts = DEFAULT_ATTEMPTS,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: 'Serializable',
      });
    } catch (error) {
      if (!isWriteConflict(error) || attempt === attempts) {
        throw error;
      }
      lastError = error;
      // Small jitter so two conflicting writers do not retry in lockstep.
      await new Promise((resolve) =>
        setTimeout(resolve, 10 * attempt + Math.random() * 10),
      );
    }
  }
  throw lastError;
}

/** Assigns 0..n-1 positions to the given ids, using the supplied delegate. */
export async function applyPositions(
  ids: readonly string[],
  update: (id: string, position: number) => Promise<unknown>,
): Promise<void> {
  let position = 0;
  for (const id of ids) {
    await update(id, position);
    position += 1;
  }
}

/** Moves `id` to `targetIndex` inside `ids`, clamping the index. */
export function insertAt(
  ids: readonly string[],
  id: string,
  targetIndex: number,
): string[] {
  const without = ids.filter((candidate) => candidate !== id);
  const index = Number.isFinite(targetIndex)
    ? Math.min(Math.max(Math.trunc(targetIndex), 0), without.length)
    : without.length;
  without.splice(index, 0, id);
  return without;
}
