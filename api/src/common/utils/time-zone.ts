/**
 * Timezone arithmetic built on `Intl` only: no date library, no server-local
 * timezone assumptions. Reminders and the dashboard depend on these helpers,
 * so they are unit tested against DST transitions.
 */

const MS_PER_DAY = 86_400_000;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) {
    return cached;
  }
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  formatterCache.set(timeZone, created);
  return created;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface LocalDateTimeInput {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') {
    return false;
  }
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in the given zone. */
export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((candidate) => candidate.type === type);
    return part ? Number(part.value) : Number.NaN;
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    // Some ICU versions render midnight as hour 24.
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
export function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  // Compare whole seconds: `instant` may carry milliseconds the formatter drops.
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

const matchesLocalParts = (
  instant: Date,
  timeZone: string,
  expected: Required<LocalDateTimeInput>,
): boolean => {
  const actual = zonedParts(instant, timeZone);
  return (
    actual.year === expected.year &&
    actual.month === expected.month &&
    actual.day === expected.day &&
    actual.hour === expected.hour &&
    actual.minute === expected.minute &&
    actual.second === expected.second
  );
};

/**
 * Resolves a wall-clock date/time in an IANA zone to a UTC instant.
 *
 * Disambiguation follows `Temporal`'s `compatible` behaviour:
 * - ambiguous local times (DST fall back) resolve to the earlier instant;
 * - non-existent local times (DST spring forward) shift forward by the gap.
 */
export function localDateTimeToUtc(
  local: LocalDateTimeInput,
  timeZone: string,
): Date {
  const expected: Required<LocalDateTimeInput> = {
    year: local.year,
    month: local.month,
    day: local.day,
    hour: local.hour,
    minute: local.minute,
    second: local.second ?? 0,
  };
  const naive = Date.UTC(
    expected.year,
    expected.month - 1,
    expected.day,
    expected.hour,
    expected.minute,
    expected.second,
  );

  const offsets = new Set([
    zoneOffsetMs(new Date(naive - MS_PER_DAY), timeZone),
    zoneOffsetMs(new Date(naive), timeZone),
    zoneOffsetMs(new Date(naive + MS_PER_DAY), timeZone),
  ]);

  const candidates = [...offsets]
    .map((offset) => naive - offset)
    .sort((left, right) => left - right);

  for (const candidate of candidates) {
    const instant = new Date(candidate);
    if (matchesLocalParts(instant, timeZone, expected)) {
      return instant;
    }
  }

  // The local time does not exist: apply the offset in effect before the
  // transition, which moves the instant forward past the gap.
  const offsetBefore = zoneOffsetMs(new Date(naive - MS_PER_DAY), timeZone);
  return new Date(naive - offsetBefore);
}

/** First instant of the local day that contains `instant`. */
export function startOfDayUtc(instant: Date, timeZone: string): Date {
  const local = zonedParts(instant, timeZone);
  return localDateTimeToUtc(
    {
      year: local.year,
      month: local.month,
      day: local.day,
      hour: 0,
      minute: 0,
    },
    timeZone,
  );
}

/** First instant of the local day after the one that contains `instant`. */
export function startOfNextDayUtc(instant: Date, timeZone: string): Date {
  const local = zonedParts(instant, timeZone);
  const next = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
  return localDateTimeToUtc(
    {
      year: next.getUTCFullYear(),
      month: next.getUTCMonth() + 1,
      day: next.getUTCDate(),
      hour: 0,
      minute: 0,
    },
    timeZone,
  );
}

/** Adds whole local days to an instant, keeping the wall-clock time. */
export function addLocalDays(
  instant: Date,
  days: number,
  timeZone: string,
): Date {
  const local = zonedParts(instant, timeZone);
  const shifted = new Date(
    Date.UTC(
      local.year,
      local.month - 1,
      local.day + days,
      local.hour,
      local.minute,
      local.second,
    ),
  );
  return localDateTimeToUtc(
    {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds(),
    },
    timeZone,
  );
}

const displayFormatterCache = new Map<string, Intl.DateTimeFormat>();

/** Human-readable local date/time for notification bodies. */
export function formatInZone(
  instant: Date,
  timeZone: string,
  locale = 'en-GB',
): string {
  const cacheKey = `${locale}:${timeZone}`;
  let formatter = displayFormatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    displayFormatterCache.set(cacheKey, formatter);
  }
  return formatter.format(instant);
}
