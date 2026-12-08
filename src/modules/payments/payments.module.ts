import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaymentConfig } from '../../config/configuration.js';
import { PaymentsController } from './payments.controller.js';
import { StripeWebhookController } from './stripe-webhook.controller.js';
import { PaymentsService } from './payments.service.js';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';
import { PAYMENT_PROVIDER } from '../../infrastructure/payments/payment-provider.js';
import { MockPaymentProvider } from '../../infrastructure/payments/mock-payment.provider.js';
import { StripePaymentProvider } from '../../infrastructure/payments/stripe-payment.provider.js';
import Stripe from 'stripe';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [PaymentsController, StripeWebhookController],
  providers: [
    PaymentsService,
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<PaymentConfig>('payment');

        if (config.provider === 'stripe') {
          if (!config.stripeSecretKey) {
            throw new Error('STRIPE_SECRET_KEY is required when PAYMENT_PROVIDER=stripe.');
          }
          if (!config.stripeWebhookSecret) {
            throw new Error('STRIPE_WEBHOOK_SECRET is required when PAYMENT_PROVIDER=stripe.');
          }

          const stripe = new Stripe(config.stripeSecretKey);
          return new StripePaymentProvider(stripe, config.stripeWebhookSecret);
        }

        return new MockPaymentProvider();
      },
    },
  ],
  exports: [PaymentsService, PAYMENT_PROVIDER],
})
export class PaymentsModule {}
