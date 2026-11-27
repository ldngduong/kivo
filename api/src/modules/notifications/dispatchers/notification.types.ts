/** The notification payload built from a due reminder. */
export interface ReminderNotification {
  reminderId: string;
  title: string;
  /** One-line summary already safe to display (plain text). */
  body: string;
  scheduledAt: Date;
  timezone: string;
  targetType?: string;
  targetId?: string | null;
  workspaceId?: string;
}

export interface WebhookDeliveryTarget {
  chatId?: string;
  address?: string;
}
