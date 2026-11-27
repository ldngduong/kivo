/** Queue names. Kept in one place so producers and processors cannot drift. */
export const QUEUE_BOOKMARK_METADATA = 'bookmark-metadata';
export const QUEUE_REMINDERS = 'reminders';

/** BullMQ key prefix: everything owned by this app sits under it in Redis. */
export const QUEUE_PREFIX = 'myworkspace';

/** Job names inside each queue. */
export const JOB_EXTRACT_BOOKMARK_METADATA = 'extract-metadata';
export const JOB_DELIVER_REMINDER = 'deliver-reminder';

export const REMINDER_JOB_ATTEMPTS = 5;
export const REMINDER_JOB_BACKOFF_MS = 30_000;
export const METADATA_JOB_ATTEMPTS = 3;
export const METADATA_JOB_BACKOFF_MS = 10_000;
