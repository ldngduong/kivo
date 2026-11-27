import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/configuration.js';
import { DeliveryError } from '../../common/errors/delivery-error.js';
import { describeError, redactSecrets } from '../../common/utils/redact.js';
import type { EmailMessage } from './email.types.js';

const REQUEST_TIMEOUT_MS = 15_000;

export interface ResendCredentials {
  apiKey: string;
  from: string;
}

interface ResendErrorBody {
  statusCode?: number;
  name?: string;
  message?: string;
}

/**
 * Low-level Resend client. Credentials are supplied per call, so each account
 * can use its own API key (Settings) while self-hosters may fall back to the
 * instance environment values.
 *
 * 429/5xx/network failures are transient (the reminder worker retries);
 * 4xx responses (bad key, unverified sender domain, invalid payload) are
 * permanent.
 */
@Injectable()
export class EmailService {
  private readonly baseUrl: string;

  constructor(config: AppConfigService) {
    this.baseUrl = config.resendApiBaseUrl.replace(/\/+$/, '');
  }

  async send(
    message: EmailMessage,
    credentials: ResendCredentials,
  ): Promise<void> {
    const payload: Record<string, unknown> = {
      from: credentials.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
    };
    if (message.html) {
      payload.html = message.html;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${credentials.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new DeliveryError(
        `Resend request failed: ${describeError(error)}`,
        false,
      );
    }

    if (response.ok) {
      return;
    }

    const errorBody = (await response.json().catch(() => undefined)) as
      ResendErrorBody | undefined;
    const name = errorBody?.name ? ` (${errorBody.name})` : '';
    const description = redactSecrets(
      errorBody?.message ?? `HTTP ${response.status}`,
    );
    const permanent = response.status !== 429 && response.status < 500;
    throw new DeliveryError(
      `Resend rejected the email${name}: ${description}`,
      permanent,
    );
  }
}
