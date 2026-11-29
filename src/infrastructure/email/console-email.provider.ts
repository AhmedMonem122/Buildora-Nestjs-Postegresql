import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { EmailMessage, EmailProvider } from './email.provider.js';

/**
 * Development/test provider (§16). It logs only non-sensitive delivery
 * metadata; the rendered message, including its action link, stays in memory.
 */
@Injectable()
export class ConsoleEmailProvider implements EmailProvider {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(ConsoleEmailProvider.name);
  }

  async send(message: EmailMessage): Promise<void> {
    this.logger.debug(
      {
        event: 'email.delivery',
        provider: 'console',
        templateTag: message.tags?.[0] ?? null,
        recipient: message.to.email,
        subject: message.subject,
      },
      'Console email delivery prepared.',
    );
  }
}
