import { describe, expect, it } from 'vitest';
import {
  computeNextOccurrenceUtc,
  computeSnoozePresetUtc,
  normalizeRecurrenceRule,
} from './recurrence.js';

describe('recurrence utilities', () => {
  it('validates and normalizes RFC 5545 RRULE patterns', () => {
    expect(normalizeRecurrenceRule('rrule:freq=daily')).toBe('FREQ=DAILY');
    expect(normalizeRecurrenceRule('  FREQ=WEEKLY;BYDAY=MO,WE,FR  ')).toContain(
      'FREQ=WEEKLY',
    );
  });

  it('rejects unsupported sub-daily frequencies and invalid intervals', () => {
    expect(() => normalizeRecurrenceRule('FREQ=MINUTELY')).toThrow();
    expect(() => normalizeRecurrenceRule('FREQ=DAILY;INTERVAL=0')).toThrow();
    expect(() => normalizeRecurrenceRule('FREQ=DAILY;BYHOUR=9')).toThrow();
    expect(() => normalizeRecurrenceRule('FREQ=DAILY;BYMINUTE=15')).toThrow();
    expect(() => normalizeRecurrenceRule('FREQ=DAILY;BYSECOND=0')).toThrow();
    expect(() => normalizeRecurrenceRule('FREQ=DAILY;COUNT=5')).toThrow();
    expect(() =>
      normalizeRecurrenceRule('FREQ=DAILY;UNTIL=20270101T000000Z'),
    ).toThrow();
    expect(() => normalizeRecurrenceRule('NOT_A_RULE')).toThrow();
  });

  it('computes DST-safe next occurrences preserving local wall-clock time', () => {
    // 2026-03-07 09:00 EST (UTC-5) -> 14:00Z; US DST springs forward on 2026-03-08!
    const beforeDst = new Date('2026-03-07T14:00:00.000Z');
    const next = computeNextOccurrenceUtc(
      'FREQ=DAILY',
      beforeDst,
      'America/New_York',
    );
    expect(next).not.toBeNull();
    // Next day 09:00 EDT (UTC-4) must be 13:00Z, NOT 14:00Z!
    expect(next?.toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });

  it('returns null when next occurrence exceeds recurrenceEndAt', () => {
    const start = new Date('2026-05-01T09:00:00.000Z');
    const end = new Date('2026-05-01T12:00:00.000Z');
    expect(
      computeNextOccurrenceUtc('FREQ=DAILY', start, 'UTC', end),
    ).toBeNull();
  });

  it('computes preset snooze instants accurately', () => {
    const now = new Date('2026-05-01T10:00:00.000Z');
    expect(computeSnoozePresetUtc('15m', now, 'UTC').toISOString()).toBe(
      '2026-05-01T10:15:00.000Z',
    );
    expect(computeSnoozePresetUtc('1h', now, 'UTC').toISOString()).toBe(
      '2026-05-01T11:00:00.000Z',
    );
    // Tomorrow 09:00 in Asia/Ho_Chi_Minh (UTC+7) = 02:00Z
    expect(
      computeSnoozePresetUtc(
        'tomorrow_morning',
        now,
        'Asia/Ho_Chi_Minh',
      ).toISOString(),
    ).toBe('2026-05-02T02:00:00.000Z');
  });
});
