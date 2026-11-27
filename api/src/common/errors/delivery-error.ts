/**
 * A delivery failure carries whether retrying can help. Permanent failures
 * (bad chat id, revoked bot, a revoked Resend key, an unverified sending domain)
 * are not retried; the delivery is recorded as failed and the reason is surfaced
 * to the owner.
 */
export class DeliveryError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'DeliveryError';
  }
}
