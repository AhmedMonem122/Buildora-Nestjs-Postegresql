import type { Prisma } from '../../generated/prisma/client.js';
import type Stripe from 'stripe';

export type PaymentProviderName = 'mock' | 'stripe';

export interface CreatePaymentIntentInput {
  orderId: string;
  paymentId: string;
  amount: Prisma.Decimal;
  currency: string;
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

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createPaymentIntent(input: CreatePaymentIntentInput): Promise<CreatedPaymentIntent>;
  retrievePaymentIntent(providerPaymentId: string): Promise<CreatedPaymentIntent>;
  createRefund(input: CreateRefundInput): Promise<CreatedRefund>;
  retrieveRefund(providerRefundId: string): Promise<CreatedRefund>;
  listRefunds(providerPaymentId: string): Promise<CreatedRefund[]>;
  verifyWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event;
}

export const PAYMENT_PROVIDER = Symbol('PaymentProvider');
