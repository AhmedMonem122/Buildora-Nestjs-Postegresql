import type Stripe from 'stripe';
import type {
  CreatePaymentIntentInput,
  CreateRefundInput,
  CreatedPaymentIntent,
  CreatedRefund,
  PaymentProvider,
} from './payment-provider.js';

export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock' as const;

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent> {
    return {
      provider: 'mock',
      providerPaymentId: `mock_${input.orderId}`,
      clientSecret: null,
    };
  }

  async retrievePaymentIntent(providerPaymentId: string): Promise<CreatedPaymentIntent> {
    return {
      provider: 'mock',
      providerPaymentId,
      clientSecret: null,
    };
  }

  async createRefund(input: CreateRefundInput): Promise<CreatedRefund> {
    return {
      providerRefundId: `mock_refund_${input.orderId}`,
      status: 'succeeded',
    };
  }

  async retrieveRefund(_providerRefundId: string): Promise<CreatedRefund> {
    throw new Error('Mock refunds do not require reconciliation.');
  }

  async listRefunds(_providerPaymentId: string): Promise<CreatedRefund[]> {
    return [];
  }

  verifyWebhookEvent(_rawBody: Buffer, _signature: string): Stripe.Event {
    throw new Error('Mock webhooks use the generic /payments/webhooks/:provider endpoint.');
  }
}
