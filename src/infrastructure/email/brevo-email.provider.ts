import { Injectable } from '@nestjs/common';
import { EmailDeliveryError } from './email-delivery.error.js';
import type { EmailMessage, EmailProvider } from './email.provider.js';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const MAX_RETRY_DELAY_MS = 10_000;

export interface BrevoEmailProviderConfig {
  apiKey: string;
  fromAddress: string;
  fromName: string;
  timeoutMs: number;
  retryAttempts: number;
  retryBaseDelayMs: number;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const seconds = Number(value.trim());

  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  }

  const dateMs = Date.parse(value);

  if (Number.isFinite(dateMs)) {
    return Math.min(Math.max(dateMs - Date.now(), 0), MAX_RETRY_DELAY_MS);
  }

  return undefined;
}

function backoffDelay(baseMs: number, retryIndex: number): number {
  const exponential = baseMs * 2 ** retryIndex;
  const jitter = Math.floor(Math.random() * baseMs);

  return Math.min(exponential + jitter, MAX_RETRY_DELAY_MS);
}

/**
 * Direct Brevo v3 transport (§16). No SDK is used. Only the fixed endpoint,
 * configured sender, and caller-rendered message are sent; nothing about the
 * request is logged here.
 */
@Injectable()
export class BrevoEmailProvider implements EmailProvider {
  constructor(private readonly config: BrevoEmailProviderConfig) {}

  async send(message: EmailMessage): Promise<void> {
    const maxAttempts = this.config.retryAttempts + 1;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const response = await fetch(BREVO_ENDPOINT, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'api-key': this.config.apiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            sender: { email: this.config.fromAddress, name: this.config.fromName },
            to: [message.to],
            ...(message.replyTo ? { replyTo: message.replyTo } : {}),
            subject: message.subject,
            htmlContent: message.html,
            textContent: message.text,
            ...(message.tags && message.tags.length > 0 ? { tags: message.tags } : {}),
          }),
          // Prevent the API key from following a redirect to another origin.
          redirect: 'error',
          signal: AbortSignal.timeout(this.config.timeoutMs),
        });

        if (response.ok) {
          return;
        }

        const attemptCount = attempt + 1;

        // Other 4xx responses are configuration/payload errors and are not
        // retried. Their body is never read or logged.
        if (response.status < 500 && response.status !== 429) {
          throw new EmailDeliveryError({
            provider: 'brevo',
            status: response.status,
            attemptCount,
          });
        }

        if (attempt === maxAttempts - 1) {
          throw new EmailDeliveryError({
            provider: 'brevo',
            status: response.status,
            attemptCount,
          });
        }

        const delayMs =
          parseRetryAfter(response.headers.get('retry-after')) ??
          backoffDelay(this.config.retryBaseDelayMs, attempt);

        await this.wait(delayMs);
      } catch (error) {
        if (error instanceof EmailDeliveryError) {
          throw error;
        }

        const attemptCount = attempt + 1;

        if (attempt === maxAttempts - 1) {
          throw new EmailDeliveryError({ provider: 'brevo', attemptCount });
        }

        await this.wait(backoffDelay(this.config.retryBaseDelayMs, attempt));
      }
    }
  }

  private async wait(delayMs: number): Promise<void> {
    if (delayMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delayMs);
      });
    }
  }
}
