import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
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

  function intentInput(amount: string, currency: string): {
    orderId: string;
    paymentId: string;
    amount: Prisma.Decimal;
    currency: string;
  } {
    return {
      orderId: 'order-1',
      paymentId: 'payment-1',
      amount: new Prisma.Decimal(amount),
      currency,
    };
  }

  it('creates a PaymentIntent with minor units and metadata', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_1', client_secret: 'secret' });
    const result = await provider.createPaymentIntent(intentInput('12.34', 'USD'));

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

  it('uses the zero-decimal Stripe representation for JPY', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_jpy', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('100', 'JPY'));

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 100, currency: 'jpy' }),
      expect.anything(),
    );
  });

  it('sends MGA as a whole-unit amount, not as ISO two-decimal minor units', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_mga', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('5', 'MGA'));

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 5, currency: 'mga' }),
      expect.anything(),
    );
  });

  it('rejects a fractional MGA amount before calling Stripe', async () => {
    stripe.paymentIntents.create.mockClear();

    await expect(provider.createPaymentIntent(intentInput('5.50', 'MGA'))).rejects.toThrow(
      /cannot be represented/,
    );
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('sends ISK with the Stripe two-decimal compatibility representation', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_isk', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('5', 'ISK'));

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 500, currency: 'isk' }),
      expect.anything(),
    );
  });

  it('sends UGX with the Stripe two-decimal compatibility representation', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_ugx', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('5', 'UGX'));

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 500, currency: 'ugx' }),
      expect.anything(),
    );
  });

  it.each(['CLF', 'UYW', 'UYI'])(
    'rejects %s as a currency Stripe PaymentIntents cannot charge',
    async (currency) => {
      stripe.paymentIntents.create.mockClear();

      await expect(provider.createPaymentIntent(intentInput('10', currency))).rejects.toThrow(
        /not supported by Stripe PaymentIntents/,
      );
      expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
    },
  );

  it('uses the three-decimal ISO minor unit for KWD', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_kwd', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('1.234', 'KWD'));

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1234, currency: 'kwd' }),
      expect.anything(),
    );
  });

  it('accepts the documented minimum and rejects an amount below it', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_min', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('0.50', 'USD'));
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 50 }),
      expect.anything(),
    );

    stripe.paymentIntents.create.mockClear();
    await expect(provider.createPaymentIntent(intentInput('0.49', 'USD'))).rejects.toThrow(
      /minimum charge/,
    );
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('enforces the eight-digit PaymentIntent maximum', async () => {
    stripe.paymentIntents.create.mockResolvedValue({ id: 'pi_max', client_secret: 'secret' });
    await provider.createPaymentIntent(intentInput('999999.99', 'USD'));
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 99_999_999 }),
      expect.anything(),
    );

    stripe.paymentIntents.create.mockClear();
    await expect(provider.createPaymentIntent(intentInput('1000000.00', 'USD'))).rejects.toThrow(
      /maximum/,
    );
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('uses the Stripe policy for refund amounts', async () => {
    stripe.refunds.create.mockResolvedValue({ id: 're_jpy', status: 'succeeded' });
    await provider.createRefund({
      orderId: 'order-1',
      paymentId: 'payment-1',
      providerPaymentId: 'pi_jpy',
      amount: new Prisma.Decimal('250'),
      currency: 'JPY',
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 250 }),
      expect.anything(),
    );
  });

  it('uses the Stripe policy for a zero-decimal-compatible refund', async () => {
    stripe.refunds.create.mockResolvedValue({ id: 're_isk', status: 'succeeded' });
    await provider.createRefund({
      orderId: 'order-1',
      paymentId: 'payment-1',
      providerPaymentId: 'pi_isk',
      amount: new Prisma.Decimal('5'),
      currency: 'ISK',
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 500 }),
      expect.anything(),
    );
  });

  it('rejects an unknown currency before calling Stripe', async () => {
    stripe.paymentIntents.create.mockClear();

    await expect(provider.createPaymentIntent(intentInput('10', 'ZZZ'))).rejects.toThrow(
      /ISO 4217/,
    );
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it('verifies webhook signatures through the SDK', () => {
    const expected = { id: 'evt_1', type: 'payment_intent.succeeded' } as any;
    stripe.webhooks.constructEvent.mockReturnValue(expected);
    const actual = provider.verifyWebhookEvent(Buffer.from('{}'), 'sig');
    expect(actual.id).toBe('evt_1');
    expect(stripe.webhooks.constructEvent).toHaveBeenCalledWith(Buffer.from('{}'), 'sig', 'whsec_test');
  });
});
