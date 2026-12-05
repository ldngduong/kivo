import rrulePkg from 'rrule';
import { badRequest } from '../errors/app-exception.js';
import {
  addLocalDays,
  isValidTimeZone,
  localDateTimeToUtc,
  zonedParts,
} from './time-zone.js';

const { RRule, Frequency } = rrulePkg;

const ALLOWED_FREQUENCIES = new Set<number>([
  Frequency.DAILY,
  Frequency.WEEKLY,
  Frequency.MONTHLY,
  Frequency.YEARLY,
]);

export const SNOOZE_PRESETS = [
  '15m',
  '1h',
  '3h',
  'tomorrow_morning',
  'custom',
] as const;
export type SnoozePreset = (typeof SNOOZE_PRESETS)[number];

export const RECURRENCE_ANCHORS = ['DUE_DATE', 'COMPLETION_DATE'] as const;
export type RecurrenceAnchor = (typeof RECURRENCE_ANCHORS)[number];

/**
 * Validates and normalizes an RFC 5545 RRULE string (with or without `RRULE:`
 * prefix). Restricts frequency to DAILY/WEEKLY/MONTHLY/YEARLY so misconfigured
 * rules cannot flood background queues.
 */
export function normalizeRecurrenceRule(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^RRULE:/i, '')
    .toUpperCase();
  if (!cleaned || cleaned.length > 256) {
    throw badRequest('Invalid recurrenceRule format', [
      { field: 'recurrenceRule', message: 'invalid RRULE string' },
    ]);
  }

  let parsed: ReturnType<typeof RRule.parseString>;
  try {
    parsed = RRule.parseString(cleaned);
  } catch {
    throw badRequest('Invalid recurrenceRule format', [
      { field: 'recurrenceRule', message: 'invalid RRULE string' },
    ]);
  }

  if (parsed.freq === undefined || !ALLOWED_FREQUENCIES.has(parsed.freq)) {
    throw badRequest(
      'recurrenceRule frequency must be DAILY, WEEKLY, MONTHLY, or YEARLY',
      [{ field: 'recurrenceRule', message: 'unsupported frequency' }],
    );
  }

  if (
    parsed.interval !== undefined &&
    (!Number.isInteger(parsed.interval) ||
      parsed.interval < 1 ||
      parsed.interval > 365)
  ) {
    throw badRequest('recurrenceRule INTERVAL must be between 1 and 365', [
      { field: 'recurrenceRule', message: 'invalid interval' },
    ]);
  }

  if (
    parsed.bysecond !== undefined ||
    parsed.byminute !== undefined ||
    parsed.byhour !== undefined
  ) {
    throw badRequest(
      'recurrenceRule cannot specify sub-daily BYHOUR, BYMINUTE, or BYSECOND',
      [{ field: 'recurrenceRule', message: 'sub-daily parts are not allowed' }],
    );
  }

  if (parsed.count !== undefined || parsed.until !== undefined) {
    throw badRequest(
      'recurrenceRule cannot include COUNT or UNTIL; use recurrenceEndAt instead',
      [
        {
          field: 'recurrenceRule',
          message: 'use recurrenceEndAt to bound recurrence',
        },
      ],
    );
  }

  // Canonicalize without DTSTART so it remains a pure recurrence pattern.
  const { dtstart: _ignored, ...rest } = parsed;
  void _ignored;
  return RRule.optionsToString(rest).replace(/^RRULE:/i, '');
}

/**
 * Computes the next UTC occurrence strictly after `anchorUtc` in the owner's
 * IANA timezone, preserving local wall-clock time across DST transitions.
 */
export function computeNextOccurrenceUtc(
  ruleStr: string,
  anchorUtc: Date,
  timeZone: string,
  endAt?: Date | null,
): Date | null {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const cleaned = ruleStr.trim().replace(/^RRULE:/i, '');
  const parsed = RRule.parseString(cleaned);
  if (parsed.freq === undefined || !ALLOWED_FREQUENCIES.has(parsed.freq)) {
    return null;
  }

  const local = zonedParts(anchorUtc, safeZone);
  const floatingAnchor = new Date(
    Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    ),
  );

  const rule = new RRule({
    ...parsed,
    dtstart: floatingAnchor,
  });

  const nextFloating = rule.after(floatingAnchor, false);
  if (!nextFloating) {
    return null;
  }

  const nextUtc = localDateTimeToUtc(
    {
      year: nextFloating.getUTCFullYear(),
      month: nextFloating.getUTCMonth() + 1,
      day: nextFloating.getUTCDate(),
      hour: nextFloating.getUTCHours(),
      minute: nextFloating.getUTCMinutes(),
      second: nextFloating.getUTCSeconds(),
    },
    safeZone,
  );

  if (endAt && nextUtc.getTime() > endAt.getTime()) {
    return null;
  }

  return nextUtc;
}

/**
 * Computes a preset snooze UTC instant relative to `nowUtc` in `timeZone`.
 */
export function computeSnoozePresetUtc(
  preset: Exclude<SnoozePreset, 'custom'>,
  nowUtc: Date,
  timeZone: string,
): Date {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  switch (preset) {
    case '15m':
      return new Date(nowUtc.getTime() + 15 * 60_000);
    case '1h':
      return new Date(nowUtc.getTime() + 60 * 60_000);
    case '3h':
      return new Date(nowUtc.getTime() + 3 * 60 * 60_000);
    case 'tomorrow_morning': {
      const tomorrow = addLocalDays(nowUtc, 1, safeZone);
      const parts = zonedParts(tomorrow, safeZone);
      return localDateTimeToUtc(
        {
          year: parts.year,
          month: parts.month,
          day: parts.day,
          hour: 9,
          minute: 0,
          second: 0,
        },
        safeZone,
      );
    }
  }
}
