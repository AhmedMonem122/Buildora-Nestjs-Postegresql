import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import type { EmailConfig } from '../../config/configuration.js';
import { BrevoEmailProvider } from './brevo-email.provider.js';
import { ConsoleEmailProvider } from './console-email.provider.js';
import { EmailService } from './email.service.js';
import { EMAIL_PROVIDER } from './email.provider.js';

@Module({
  providers: [
    EmailService,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService, PinoLogger],
      useFactory: (configService: ConfigService, logger: PinoLogger) => {
        const config = configService.getOrThrow<EmailConfig>('email');

        if (config.provider === 'brevo') {
          if (!config.brevoApiKey || !config.fromAddress) {
            throw new Error('Brevo email configuration is incomplete.');
          }

          return new BrevoEmailProvider({
            apiKey: config.brevoApiKey,
            fromAddress: config.fromAddress,
            fromName: config.fromName,
            timeoutMs: config.timeoutMs,
            retryAttempts: config.retryAttempts,
            retryBaseDelayMs: config.retryBaseDelayMs,
          });
        }

        return new ConsoleEmailProvider(logger);
      },
    },
  ],
  exports: [EmailService, EMAIL_PROVIDER],
})
export class EmailModule {}
