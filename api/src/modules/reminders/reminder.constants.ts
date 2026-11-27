export const REMINDER_TARGET_TYPES = [
  'TASK',
  'BOOKMARK',
  'STANDALONE',
] as const;
export type ReminderTargetTypeValue = (typeof REMINDER_TARGET_TYPES)[number];

export const REMINDER_STATUSES = [
  'PENDING',
  'PROCESSING',
  'SENT',
  'FAILED',
  'CANCELLED',
] as const;
export type ReminderStatusValue = (typeof REMINDER_STATUSES)[number];

/** Local wall-clock form accepted by the API: `2026-02-01T09:30` (seconds optional). */
export const LOCAL_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

/** A reminder may not be scheduled further than ten years out. */
export const MAX_REMINDER_HORIZON_MS = 10 * 365 * 24 * 60 * 60 * 1000;

/** Reminders are startable this far in the past (clock skew tolerance). */
export const SCHEDULE_PAST_TOLERANCE_MS = 60 * 1000;
