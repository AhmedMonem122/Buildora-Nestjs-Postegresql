import { describe, expect, it, vi } from 'vitest';
import { StripePaymentProvider } from './stripe-payment.provider.js';

describe('StripePaymentProvider', () => {
  const stripe: any = {
    paymentIntents: {
      create: vi.fn(),
      retrieve: vi.fn(),
    },
    refunds: {
      create: vi.fn(),
    },
    webhooks: {
      constructEvent: vi.fn(),
    },
  };

  const provider = new StripePaymentProvider(stripe, 'whsec_test');

  it('creates a PaymentIntent with minor units and metadata', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_1', client_secret: 'secret' });
    const result = await provider.createPaymentIntent({
      orderId: 'order-1',
      paymentId: 'payment-1',
      amount: 12.34 as any,
      currency: 'USD',
    });

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1234, currency: 'usd', metadata: { orderId: 'order-1', paymentId: 'payment-1', source: 'buildora' } }),
      expect.objectContaining({ idempotencyKey: 'buildora_payment_intent_payment-1' }),
    );
    expect(result).toEqual({ provider: 'stripe', providerPaymentId: 'pi_1', clientSecret: 'secret' });
  });

  it('retrieves an existing PaymentIntent', async () => {
    stripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', client_secret: 'secret' });
    const result = await provider.retrievePaymentIntent('pi_1');
    expect(result.clientSecret).toBe('secret');
  });

  it('creates a refund with a stable idempotency key', async () => {
    stripe.refunds.create.mockResolvedValue({ id: 're_1', status: 'succeeded' });
    const result = await provider.createRefund({
      orderId: 'order-1',
      paymentId: 'payment-1',
      providerPaymentId: 'pi_1',
      amount: 12.34 as any,
      currency: 'USD',
      idempotencyKey: 'refund-key',
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({ payment_intent: 'pi_1', amount: 1234 }),
      expect.objectContaining({ idempotencyKey: 'refund-key' }),
    );
    expect(result).toMatchObject({ providerRefundId: 're_1', status: 'succeeded' });
  });

  it('verifies webhook signatures through the SDK', () => {
    const expected = { id: 'evt_1', type: 'payment_intent.succeeded' } as any;
    stripe.webhooks.constructEvent.mockReturnValue(expected);
    const actual = provider.verifyWebhookEvent(Buffer.from('{}'), 'sig');
    expect(actual.id).toBe('evt_1');
    expect(stripe.webhooks.constructEvent).toHaveBeenCalledWith(Buffer.from('{}'), 'sig', 'whsec_test');
  });
});
