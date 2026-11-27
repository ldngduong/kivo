import { describe, expect, it } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import { applyPositions, insertAt, runSerializable } from './transaction.js';

interface FakeClient {
  id: number;
}

type FakePrisma = Parameters<typeof runSerializable>[0];

const fakePrisma = (
  run: (
    work: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) => Promise<unknown>,
): FakePrisma => ({
  $transaction: ((work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    run(work)) as FakePrisma['$transaction'],
});

const asFakeTx = (): Prisma.TransactionClient =>
  ({ id: 0 }) as unknown as Prisma.TransactionClient;

describe('ordering helpers', () => {
  it('inserts at a clamped index', () => {
    expect(insertAt(['a', 'b', 'c'], 'd', 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(insertAt(['a', 'b', 'c'], 'd', -5)).toEqual(['d', 'a', 'b', 'c']);
    expect(insertAt(['a', 'b', 'c'], 'd', 99)).toEqual(['a', 'b', 'c', 'd']);
    expect(insertAt(['a', 'b', 'c'], 'b', 2)).toEqual(['a', 'c', 'b']);
    expect(insertAt(['a', 'b'], 'a', 0)).toEqual(['a', 'b']);
  });

  it('assigns dense positions', async () => {
    const assigned: Array<[string, number]> = [];
    await applyPositions(['x', 'y', 'z'], async (id, position) => {
      assigned.push([id, position]);
    });
    expect(assigned).toEqual([
      ['x', 0],
      ['y', 1],
      ['z', 2],
    ]);
  });
});

describe('runSerializable', () => {
  it('returns the transaction result', async () => {
    const prisma = fakePrisma(async (work) => work(asFakeTx()));
    await expect(
      runSerializable(prisma, async () => {
        const tx = asFakeTx() as unknown as FakeClient;
        return tx.id;
      }),
    ).resolves.toBe(0);
  });

  it('retries a write conflict and eventually succeeds', async () => {
    let attempts = 0;
    const conflict = Object.assign(new Error('write conflict'), {
      code: 'P2034',
    });
    const prisma = fakePrisma(async (work) => {
      attempts += 1;
      if (attempts < 3) {
        throw conflict;
      }
      return work(asFakeTx());
    });

    await expect(runSerializable(prisma, async () => attempts)).resolves.toBe(
      3,
    );
    expect(attempts).toBe(3);
  });

  it('does not retry unrelated errors', async () => {
    let attempts = 0;
    const prisma = fakePrisma(async () => {
      attempts += 1;
      throw Object.assign(new Error('unique constraint'), { code: 'P2002' });
    });

    await expect(runSerializable(prisma, async () => null)).rejects.toThrow(
      'unique constraint',
    );
    expect(attempts).toBe(1);
  });
});
