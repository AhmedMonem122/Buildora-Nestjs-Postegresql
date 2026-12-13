import type Stripe from 'stripe';
import type {
  CancelPaymentIntentResult,
  CreatePaymentIntentInput,
  CreateRefundInput,
  CreatedPaymentIntent,
  CreatedRefund,
  PaymentProvider,
} from './payment-provider.js';
import { stripeAmount, stripeChargeAmount, stripeCurrencyCode } from './stripe-currency.js';

export class StripePaymentProvider implements PaymentProvider {
  constructor(
    private readonly stripe: Stripe,
    private readonly webhookSecret: string,
  ) {}

  readonly name = 'stripe' as const;

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent> {
    const paymentIntent = await this.stripe.paymentIntents.create(
      {
        amount: stripeChargeAmount(input.amount, input.currency),
        currency: stripeCurrencyCode(input.currency),
        metadata: {
          orderId: input.orderId,
          paymentId: input.paymentId,
          source: 'buildora',
        },
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: input.idempotencyKey ?? `buildora_payment_intent_${input.paymentId}` },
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

  /**
   * Finds the intent that belongs to a persisted payment id through Stripe
   * Search on the metadata written at creation. This runs only after the
   * creation idempotency key can no longer be replayed (24 hours), where a
   * replay would create a second PaymentIntent.
   */
  async findPaymentIntentForPayment(paymentId: string): Promise<CreatedPaymentIntent | null> {
    const result = await this.stripe.paymentIntents.search({
      query: `metadata['paymentId']:'${paymentId.replace(/'/g, '')}'`,
      limit: 1,
    });
    const found = result.data?.[0];
    if (!found) return null;

    // Retrieve the object so the client secret is present and current.
    return this.retrievePaymentIntent(found.id);
  }

  /**
   * Cancels a PaymentIntent and reports the provider-confirmed state.
   *
   * Stripe can only cancel an intent that is not processing and not captured.
   * `requires_capture` already holds an authorization, and `processing` may
   * still succeed, so both are reported as `uncertain`. Any provider error is
   * re-checked once; if the state still cannot be read, the outcome stays
   * `uncertain` and the caller must not treat the payment as stopped.
   */
  async cancelPaymentIntent(providerPaymentId: string): Promise<CancelPaymentIntentResult> {
    const classify = (status: string): CancelPaymentIntentResult => {
      if (status === 'canceled') {
        return { providerPaymentId, outcome: 'canceled', status };
      }
      if (status === 'succeeded') {
        return { providerPaymentId, outcome: 'succeeded', status };
      }
      return { providerPaymentId, outcome: 'uncertain', status };
    };

    let current: Stripe.PaymentIntent;
    try {
      current = await this.stripe.paymentIntents.retrieve(providerPaymentId);
    } catch {
      return {
        providerPaymentId,
        outcome: 'uncertain',
        status: 'unknown',
        reason: 'PaymentIntent state could not be retrieved.',
      };
    }

    if (current.status === 'canceled' || current.status === 'succeeded') {
      return classify(current.status);
    }
    if (current.status === 'processing' || current.status === 'requires_capture') {
      return {
        providerPaymentId,
        outcome: 'uncertain',
        status: current.status,
        reason: 'PaymentIntent can no longer be cancelled by the provider.',
      };
    }

    try {
      const canceled = await this.stripe.paymentIntents.cancel(providerPaymentId);
      return classify(canceled.status);
    } catch {
      try {
        const latest = await this.stripe.paymentIntents.retrieve(providerPaymentId);
        return classify(latest.status);
      } catch {
        return {
          providerPaymentId,
          outcome: 'uncertain',
          status: 'unknown',
          reason: 'PaymentIntent cancellation result could not be confirmed.',
        };
      }
    }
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
        amount: stripeAmount(input.amount, input.currency),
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
