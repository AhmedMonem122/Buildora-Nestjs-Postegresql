import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import type { EmailConfig } from '../../config/configuration.js';
import { EmailDeliveryError } from './email-delivery.error.js';
import { EMAIL_PROVIDER, type EmailMessage, type EmailProvider } from './email.provider.js';
import {
  buildEmailVerificationTemplate,
  buildVerificationUrl,
  EMAIL_VERIFICATION_TAG,
} from './templates/email-verification.js';
import {
  buildPasswordResetTemplate,
  buildPasswordResetUrl,
  PASSWORD_RESET_TAG,
} from './templates/password-reset.js';
import { buildNotificationTemplate } from './templates/notification.js';
import { buildWelcomeTemplate, buildWelcomeUrl, WELCOME_EMAIL_TAG } from './templates/welcome.js';
import { buildContactTemplate, CONTACT_MESSAGE_TAG } from './templates/contact.js';

export interface SendEmailVerificationInput {
  userId: string;
  email: string;
  token: string;
}

export interface SendPasswordResetInput {
  userId: string;
  email: string;
  token: string;
}

export interface SendNotificationInput {
  userId: string;
  email: string;
  title: string;
  body?: string;
}

export interface SendWelcomeEmailInput {
  userId: string;
  email: string;
  firstName: string;
}

export interface SendContactMessageInput {
  name: string;
  email: string;
  subject?: string;
  message: string;
}

/**
 * Owns email templates and delivery orchestration (§16). Provider failures are
 * logged here and never change the committed registration or its response.
 */
@Injectable()
export class EmailService {
  private readonly config: EmailConfig;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.config = configService.getOrThrow<EmailConfig>('email');
    this.logger.setContext(EmailService.name);
  }

  async sendEmailVerification(input: SendEmailVerificationInput): Promise<void> {
    const verificationUrl = buildVerificationUrl(this.config.webAppUrl, input.token);
    const template = buildEmailVerificationTemplate(verificationUrl);
    const message: EmailMessage = {
      to: { email: input.email },
      subject: template.subject,
      html: template.html,
      text: template.text,
      tags: [EMAIL_VERIFICATION_TAG],
    };

    try {
      await this.provider.send(message);
    } catch (error) {
      this.logDeliveryFailure(error, input.userId, EMAIL_VERIFICATION_TAG);
    }
  }

  async sendPasswordReset(input: SendPasswordResetInput): Promise<void> {
    const resetUrl = buildPasswordResetUrl(this.config.webAppUrl, input.token);
    const template = buildPasswordResetTemplate(resetUrl);
    const message: EmailMessage = {
      to: { email: input.email },
      subject: template.subject,
      html: template.html,
      text: template.text,
      tags: [PASSWORD_RESET_TAG],
    };

    try {
      await this.provider.send(message);
    } catch (error) {
      this.logDeliveryFailure(error, input.userId, PASSWORD_RESET_TAG);
    }
  }

  async sendNotification(input: SendNotificationInput): Promise<void> {
    const template = buildNotificationTemplate(input.title, input.body);
    const message: EmailMessage = {
      to: { email: input.email },
      subject: template.subject,
      html: template.html,
      text: template.text,
      tags: ['notification'],
    };

    try {
      await this.provider.send(message);
    } catch (error) {
      this.logDeliveryFailure(error, input.userId, 'notification');
    }
  }

  async sendWelcomeEmail(input: SendWelcomeEmailInput): Promise<void> {
    const welcomeUrl = buildWelcomeUrl(this.config.webAppUrl);
    const template = buildWelcomeTemplate(input.firstName, welcomeUrl);
    const message: EmailMessage = {
      to: { email: input.email },
      subject: template.subject,
      html: template.html,
      text: template.text,
      tags: [WELCOME_EMAIL_TAG],
    };

    try {
      await this.provider.send(message);
    } catch (error) {
      this.logDeliveryFailure(error, input.userId, WELCOME_EMAIL_TAG);
    }
  }

  /** Sends a contact-form message to the configured support inbox (reply-to set to the visitor). */
  async sendContactMessage(input: SendContactMessageInput): Promise<void> {
    const template = buildContactTemplate(input);
    const inbox = process.env.CONTACT_INBOX_EMAIL?.trim() || this.config.fromAddress || 'hello@buildora.demo';
    const message: EmailMessage = {
      to: { email: inbox, name: this.config.fromName },
      replyTo: { email: input.email, name: input.name },
      subject: template.subject,
      html: template.html,
      text: template.text,
      tags: [CONTACT_MESSAGE_TAG],
    };

    try {
      await this.provider.send(message);
    } catch (error) {
      this.logDeliveryFailure(error, 'contact-form', CONTACT_MESSAGE_TAG);
    }
  }

  private logDeliveryFailure(error: unknown, userId: string, templateTag: string): void {
    const deliveryError =
      error instanceof EmailDeliveryError
        ? error
        : new EmailDeliveryError({ provider: this.config.provider, attemptCount: 1 });

    this.logger.error(
      {
        event: 'email.delivery_failed',
        provider: deliveryError.provider,
        httpStatus: deliveryError.status ?? null,
        templateTag,
        attemptCount: deliveryError.attemptCount,
        userId,
      },
      'Email delivery failed.',
    );
  }
}
