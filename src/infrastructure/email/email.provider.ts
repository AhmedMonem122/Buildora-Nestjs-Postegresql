/**
 * Provider-neutral email contract (§16). Authentication code depends only on
 * this interface; the concrete provider is selected by `EmailModule`.
 */
export interface EmailAddress {
  email: string;
  name?: string;
}

export interface EmailMessage {
  to: EmailAddress;
  replyTo?: EmailAddress;
  subject: string;
  html: string;
  text: string;
  tags?: string[];
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export const EMAIL_PROVIDER = Symbol('EmailProvider');
