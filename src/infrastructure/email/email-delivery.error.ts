export type EmailProviderName = 'brevo' | 'console';

export interface EmailDeliveryErrorDetails {
  provider: EmailProviderName;
  status?: number;
  attemptCount: number;
}

/**
 * Carries only allow-listed delivery metadata. Provider response bodies,
 * headers, credentials, action links, and tokens are deliberately excluded.
 */
export class EmailDeliveryError extends Error {
  readonly provider: EmailProviderName;
  readonly status?: number;
  readonly attemptCount: number;

  constructor(details: EmailDeliveryErrorDetails) {
    super('Email delivery failed.');
    this.name = 'EmailDeliveryError';
    this.provider = details.provider;
    this.status = details.status;
    this.attemptCount = details.attemptCount;
  }
}
