import { describe, expect, it } from 'vitest';
import {
  addLocalDays,
  formatInZone,
  isValidTimeZone,
  localDateTimeToUtc,
  startOfDayUtc,
  startOfNextDayUtc,
  zonedParts,
  zoneOffsetMs,
} from './time-zone.js';

describe('time-zone utilities', () => {
  it('validates IANA zones', () => {
    expect(isValidTimeZone('Asia/Bangkok')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('../../etc/passwd')).toBe(false);
  });

  it('resolves a fixed-offset zone', () => {
    const instant = localDateTimeToUtc(
      { year: 2026, month: 2, day: 1, hour: 9, minute: 30 },
      'Asia/Bangkok',
    );
    expect(instant.toISOString()).toBe('2026-02-01T02:30:00.000Z');
    expect(zoneOffsetMs(instant, 'Asia/Bangkok')).toBe(7 * 60 * 60 * 1000);
  });

  it('resolves before and after a DST change', () => {
    const winter = localDateTimeToUtc(
      { year: 2026, month: 1, day: 15, hour: 12, minute: 0 },
      'America/New_York',
    );
    expect(winter.toISOString()).toBe('2026-01-15T17:00:00.000Z');

    const summer = localDateTimeToUtc(
      { year: 2026, month: 7, day: 15, hour: 12, minute: 0 },
      'America/New_York',
    );
    expect(summer.toISOString()).toBe('2026-07-15T16:00:00.000Z');
  });

  it('picks the earlier instant for an ambiguous local time (fall back)', () => {
    // 2026-11-01 01:30 happens twice in New York (-04:00, then -05:00).
    const instant = localDateTimeToUtc(
      { year: 2026, month: 11, day: 1, hour: 1, minute: 30 },
      'America/New_York',
    );
    expect(instant.toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('shifts forward for a local time that does not exist (spring forward)', () => {
    // 2026-03-08 02:30 is skipped in New York; compatible semantics move it to 03:30.
    const instant = localDateTimeToUtc(
      { year: 2026, month: 3, day: 8, hour: 2, minute: 30 },
      'America/New_York',
    );
    expect(instant.toISOString()).toBe('2026-03-08T07:30:00.000Z');
    expect(zonedParts(instant, 'America/New_York')).toMatchObject({
      hour: 3,
      minute: 30,
    });
  });

  it('computes local day boundaries across a DST transition', () => {
    // 2026-03-08 in New York is 23 hours long (02:00 → 03:00).
    const midday = new Date('2026-03-08T16:00:00.000Z'); // 12:00 EDT
    const start = startOfDayUtc(midday, 'America/New_York');
    const next = startOfNextDayUtc(midday, 'America/New_York');

    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(next.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(next.getTime() - start.getTime()).toBe(23 * 60 * 60 * 1000);
  });

  it('adds whole local days without drifting across DST', () => {
    const beforeTransition = new Date('2026-03-07T14:00:00.000Z'); // 09:00 EST
    const after = addLocalDays(beforeTransition, 2, 'America/New_York');
    expect(zonedParts(after, 'America/New_York')).toMatchObject({
      year: 2026,
      month: 3,
      day: 9,
      hour: 9,
      minute: 0,
    });
  });

  it('formats instants in the requested zone', () => {
    const formatted = formatInZone(
      new Date('2026-11-19T04:30:00.000Z'),
      'Asia/Bangkok',
      'en-GB',
    );
    expect(formatted).toContain('19');
    expect(formatted).toMatch(/11:30/);
  });
});
