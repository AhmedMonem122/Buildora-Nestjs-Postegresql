import type { Prisma } from '../../generated/prisma/client.js';
import type Stripe from 'stripe';

export type PaymentProviderName = 'mock' | 'stripe';

export interface CreatePaymentIntentInput {
  orderId: string;
  paymentId: string;
  amount: Prisma.Decimal;
  currency: string;
  /**
   * Stable key for one logical creation attempt. Providers keep it for a
   * limited time (Stripe: 24 hours), so callers must not replay an expired key.
   */
  idempotencyKey?: string;
}

export interface CreatedPaymentIntent {
  provider: PaymentProviderName;
  providerPaymentId: string;
  clientSecret: string | null;
}

export interface CreateRefundInput {
  orderId: string;
  paymentId: string;
  refundId?: string;
  providerPaymentId: string;
  amount: Prisma.Decimal;
  currency: string;
  idempotencyKey?: string;
  reason?: string;
}

export interface CreatedRefund {
  providerRefundId: string;
  status: 'pending' | 'succeeded' | 'failed' | 'canceled';
  amount?: number; // minor units, optional (populated on retrieval/list)
  currency?: string;
  paymentIntentId?: string;
  metadata?: Record<string, string | null | undefined>;
}

/**
 * Result of asking the provider to cancel a PaymentIntent.
 *
 * `canceled` is the only outcome that proves the intent can no longer succeed.
 * `succeeded` means the money was already taken, so the caller must refund.
 * `uncertain` means the provider did not confirm either state, so the caller
 * must not release coupon usage and must keep the outcome recoverable.
 */
export interface CancelPaymentIntentResult {
  providerPaymentId: string;
  outcome: 'canceled' | 'succeeded' | 'uncertain';
  status: string;
  reason?: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent>;
  retrievePaymentIntent(providerPaymentId: string): Promise<CreatedPaymentIntent>;
  /**
   * Provider-side lookup used only when an idempotency key is too old to replay.
   * Returns the single intent that belongs to the persisted payment id, or null.
   */
  findPaymentIntentForPayment(paymentId: string): Promise<CreatedPaymentIntent | null>;
  cancelPaymentIntent(providerPaymentId: string): Promise<CancelPaymentIntentResult>;
  createRefund(input: CreateRefundInput): Promise<CreatedRefund>;
  retrieveRefund(providerRefundId: string): Promise<CreatedRefund>;
  listRefunds(providerPaymentId: string): Promise<CreatedRefund[]>;
  verifyWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event;
}

export const PAYMENT_PROVIDER = Symbol('PaymentProvider');
