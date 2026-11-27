import { describe, expect, it } from 'vitest';
import { AppException } from '../../common/errors/app-exception.js';
import { assertSchedulable, resolveScheduledAt } from './reminders.service.js';

describe('resolveScheduledAt', () => {
  it('resolves a local time in a fixed-offset zone', () => {
    expect(
      resolveScheduledAt('2026-02-01T09:30', 'Asia/Bangkok').toISOString(),
    ).toBe('2026-02-01T02:30:00.000Z');
  });

  it('accepts seconds in the local time', () => {
    expect(
      resolveScheduledAt('2026-02-01T09:30:15', 'Asia/Bangkok').toISOString(),
    ).toBe('2026-02-01T02:30:15.000Z');
  });

  it('shifts a non-existent local time forward past a DST gap', () => {
    expect(
      resolveScheduledAt('2026-03-08T02:30', 'America/New_York').toISOString(),
    ).toBe('2026-03-08T07:30:00.000Z');
  });

  it('picks the earlier instant for an ambiguous local time', () => {
    expect(
      resolveScheduledAt('2026-11-01T01:30', 'America/New_York').toISOString(),
    ).toBe('2026-11-01T05:30:00.000Z');
  });

  it('rejects an unknown timezone', () => {
    try {
      resolveScheduledAt('2026-02-01T09:30', 'Mars/Olympus_Mons');
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe('TIMEZONE_INVALID');
    }
  });

  it('rejects an impossible calendar date', () => {
    try {
      resolveScheduledAt('2026-02-31T09:30', 'Asia/Bangkok');
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(400);
    }
  });
});

describe('assertSchedulable', () => {
  it('accepts the near future', () => {
    expect(() =>
      assertSchedulable(new Date(Date.now() + 60_000)),
    ).not.toThrow();
  });

  it('tolerates a small clock skew in the past', () => {
    expect(() => assertSchedulable(new Date(Date.now() - 5_000))).not.toThrow();
  });

  it('rejects a time clearly in the past', () => {
    try {
      assertSchedulable(new Date(Date.now() - 5 * 60_000));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as AppException).code).toBe('SCHEDULE_IN_PAST');
    }
  });

  it('rejects absurdly distant times', () => {
    expect(() =>
      assertSchedulable(new Date(Date.now() + 20 * 365 * 24 * 60 * 60 * 1000)),
    ).toThrow();
  });
});
