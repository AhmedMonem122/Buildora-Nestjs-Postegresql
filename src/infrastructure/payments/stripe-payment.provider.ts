import { Prisma } from '../../generated/prisma/client.js';
import type Stripe from 'stripe';
import type {
  CreatePaymentIntentInput,
  CreateRefundInput,
  CreatedPaymentIntent,
  CreatedRefund,
  PaymentProvider,
} from './payment-provider.js';

function minorUnits(value: Prisma.Decimal | number): number {
  return new Prisma.Decimal(value).mul(100).round().toNumber();
}

export class StripePaymentProvider implements PaymentProvider {
  constructor(
    private readonly stripe: Stripe,
    private readonly webhookSecret: string,
  ) {}

  readonly name = 'stripe' as const;

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent> {
    const paymentIntent = await this.stripe.paymentIntents.create(
      {
        amount: minorUnits(input.amount),
        currency: input.currency.toLowerCase(),
        metadata: {
          orderId: input.orderId,
          paymentId: input.paymentId,
          source: 'buildora',
        },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: `buildora_payment_intent_${input.paymentId}` },
    );

    return {
      provider: 'stripe',
      providerPaymentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret,
    };
  }

  async retrievePaymentIntent(providerPaymentId: string): Promise<CreatedPaymentIntent> {
    const paymentIntent = await this.stripe.paymentIntents.retrieve(providerPaymentId);
    return {
      provider: 'stripe',
      providerPaymentId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret,
    };
  }

  async createRefund(input: CreateRefundInput): Promise<CreatedRefund> {
    const metadata: Record<string, string> = {
      source: 'buildora',
      buildoraOrderId: input.orderId,
      orderId: input.orderId,
    };
    if (input.refundId) {
      metadata.buildoraRefundId = input.refundId;
      metadata.refundId = input.refundId;
    }

    const refund = await this.stripe.refunds.create(
      {
        payment_intent: input.providerPaymentId,
        amount: minorUnits(input.amount),
        metadata,
      },
      { idempotencyKey: input.idempotencyKey ?? `buildora_refund_${input.orderId}` },
    );

    return {
      providerRefundId: refund.id,
      status: refund.status as CreatedRefund['status'],
      amount: refund.amount ?? undefined,
      currency: refund.currency ?? undefined,
      paymentIntentId:
        typeof refund.payment_intent === 'string'
          ? refund.payment_intent
          : refund.payment_intent && typeof refund.payment_intent !== 'string'
            ? refund.payment_intent.id
            : undefined,
      metadata: refund.metadata ?? undefined,
    };
  }

  async retrieveRefund(providerRefundId: string): Promise<CreatedRefund> {
    const refund = await this.stripe.refunds.retrieve(providerRefundId);
    return {
      providerRefundId: refund.id,
      status: refund.status as CreatedRefund['status'],
      amount: refund.amount ?? undefined,
      currency: refund.currency ?? undefined,
      paymentIntentId:
        typeof refund.payment_intent === 'string'
          ? refund.payment_intent
          : refund.payment_intent && typeof refund.payment_intent !== 'string'
            ? refund.payment_intent.id
            : undefined,
      metadata: refund.metadata ?? undefined,
    };
  }

  async listRefunds(providerPaymentId: string): Promise<CreatedRefund[]> {
    const result = await this.stripe.refunds.list({ payment_intent: providerPaymentId, limit: 10 });
    return (result.data ?? []).map((refund) => ({
      providerRefundId: refund.id,
      status: refund.status as CreatedRefund['status'],
      amount: refund.amount ?? undefined,
      currency: refund.currency ?? undefined,
      paymentIntentId:
        typeof refund.payment_intent === 'string'
          ? refund.payment_intent
          : refund.payment_intent && typeof refund.payment_intent !== 'string'
            ? refund.payment_intent.id
            : undefined,
      metadata: refund.metadata ?? undefined,
    }));
  }

  verifyWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event {
    return this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
  }
}
