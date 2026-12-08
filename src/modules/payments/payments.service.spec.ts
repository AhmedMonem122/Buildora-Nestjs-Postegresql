import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service.js';
import type { PaymentProvider } from '../../infrastructure/payments/payment-provider.js';

const orderId = '11111111-1111-4111-8111-111111111111';
const paymentId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';

function makePrisma(): { prisma: any; tx: any } {
  const tx: any = {
    order: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    payment: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    paymentAttempt: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    refund: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    webhookEvent: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    inventoryItem: { findUnique: vi.fn(), update: vi.fn() },
    vendorOrder: { updateMany: vi.fn() },
  };
  const prisma: any = { ...tx, $transaction: vi.fn(async (cb: any) => cb(tx)) };
  return { prisma, tx };
}

function makeProvider(overrides: Partial<PaymentProvider> = {}): PaymentProvider {
  return {
    name: 'stripe',
    createPaymentIntent: vi.fn(),
    retrievePaymentIntent: vi.fn(),
    createRefund: vi.fn(),
    retrieveRefund: vi.fn(),
    listRefunds: vi.fn(),
    verifyWebhookEvent: vi.fn(),
    ...overrides,
  };
}

describe('PaymentsService', () => {
  let prisma: any;
  let tx: any;
  let provider: PaymentProvider;

  beforeEach(() => {
    const made = makePrisma();
    prisma = made.prisma;
    tx = made.tx;
    provider = makeProvider();
  });

  it('creates a Stripe PaymentIntent with minor units and metadata', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 12.34, currency: 'USD', providerPaymentId: null };
    tx.order.findFirst.mockResolvedValue({ id: orderId, status: 'PENDING' });
    tx.payment.findFirst.mockResolvedValue(payment);
    tx.paymentAttempt.create.mockResolvedValue({ id: 'attempt-1' });
    tx.payment.update.mockResolvedValue({ ...payment, providerPaymentId: 'pi_123' });
    (provider.createPaymentIntent as any).mockResolvedValue({ provider: 'stripe', providerPaymentId: 'pi_123', clientSecret: 'secret' });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.capture(userId, orderId, 'key-1');

    expect((provider as any).createPaymentIntent).toHaveBeenCalledWith({
      orderId,
      paymentId,
      amount: payment.amount,
      currency: 'USD',
    });
    expect(result.clientSecret).toBe('secret');
  });

  it('marks an attempt failed when Stripe provider errors', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 10, currency: 'USD', providerPaymentId: null };
    tx.order.findFirst.mockResolvedValue({ id: orderId, status: 'PENDING' });
    tx.payment.findFirst.mockResolvedValue(payment);
    tx.paymentAttempt.create.mockResolvedValue({ id: 'attempt-1' });
    (provider.createPaymentIntent as any).mockRejectedValue(new Error('stripe down'));

    const service = new PaymentsService(prisma, provider);
    await expect(service.capture(userId, orderId)).rejects.toThrow('stripe down');
    expect(tx.paymentAttempt.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED' }),
    }));
  });

  it('rejects invalid Stripe webhook signatures', async () => {
    (provider.verifyWebhookEvent as any).mockImplementation(() => {
      throw new Error('bad signature');
    });
    const service = new PaymentsService(prisma, provider);
    await expect(service.handleStripeWebhook(Buffer.from('{}'), 'bad')).rejects.toBeInstanceOf(Error);
    expect(prisma.webhookEvent.create).not.toHaveBeenCalled();
  });

  it('processes a successful Stripe payment webhook', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 10, currency: 'usd', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    tx.payment.update.mockResolvedValue({ ...payment, status: 'PAID' });
    tx.order.updateMany.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_1',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(tx.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'PAID', providerPaymentId: 'pi_123' } }));
    expect(result).toEqual({ received: true, duplicate: false });
  });

  it('processes a failed Stripe payment webhook', async () => {
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    prisma.payment.findUnique.mockResolvedValue({ id: paymentId, provider: 'stripe', status: 'PENDING', orderId, providerPaymentId: 'pi_123' });
    tx.payment.updateMany.mockResolvedValue({});
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_2',
      type: 'payment_intent.payment_failed',
      data: { object: { id: 'pi_123', metadata: { paymentId, orderId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(tx.payment.updateMany).toHaveBeenCalledWith({
      where: { id: paymentId, status: 'PENDING' },
      data: { status: 'FAILED' },
    });
  });

  it('returns duplicate for repeated Stripe webhook delivery', async () => {
    prisma.webhookEvent.findUnique.mockResolvedValue({ eventId: 'evt_3' });
    (provider.verifyWebhookEvent as any).mockReturnValue({ id: 'evt_3', type: 'payment_intent.succeeded', data: { object: {} } });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(result).toEqual({ received: true, duplicate: true });
    expect(prisma.webhookEvent.create).not.toHaveBeenCalled();
  });

  it('does not regress an already paid payment on out-of-order success', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'usd', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_4',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('throws for unknown or mismatched Stripe payment identifiers', async () => {
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(null);
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_5',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_999', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await expect(service.handleStripeWebhook(Buffer.from('{}'), 'sig')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.webhookEvent.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: 'FAILED' }),
    }));
  });

  it('executes a full Stripe refund and releases inventory', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, userId, items: [{ listingId: 'listing-1', quantity: 2 }], vendorOrders: [], payments: [payment] };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.refund.findFirst.mockResolvedValue(null);
    prisma.refund.create.mockResolvedValue({ id: 'refund-1', status: 'PENDING' });
    prisma.refund.update.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.refund.findUnique.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    (provider.createRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'succeeded' });
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.refund(userId, orderId);

    expect((provider as any).createRefund).toHaveBeenCalled();
    expect(result.status).toBe('SUCCEEDED');
    expect(tx.inventoryItem.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { reserved: 3 },
    }));
  });

  it('returns an existing succeeded refund idempotently', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, userId, items: [], vendorOrders: [], payments: [payment] };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.refund.findFirst.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.refund(userId, orderId);

    expect(result.status).toBe('SUCCEEDED');
    expect((provider as any).createRefund).not.toHaveBeenCalled();
  });

  it('preserves mock provider regression behavior', async () => {
    const mockProvider = makeProvider({ name: 'mock' });
    const payment = { id: paymentId, orderId, provider: 'mock', status: 'PENDING', amount: 10, currency: 'USD', providerPaymentId: null };
    tx.order.findFirst.mockResolvedValue({ id: orderId, status: 'PENDING' });
    tx.payment.findFirst.mockResolvedValue(payment);
    tx.paymentAttempt.create.mockResolvedValue({ id: 'attempt-1' });
    tx.payment.update.mockResolvedValue({ ...payment, status: 'PAID', providerPaymentId: `mock_${orderId}` });
    tx.order.update.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});

    const service = new PaymentsService(prisma, mockProvider);
    const result: any = await service.capture(userId, orderId);

    expect(result.status).toBe('PAID');
    expect((mockProvider as any).createPaymentIntent).not.toHaveBeenCalled();
  });

  it('handles concurrent duplicate Stripe webhook delivery via unique collision', async () => {
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockRejectedValue({ code: 'P2002' });
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_dup',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(result).toEqual({ received: true, duplicate: true });
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('recovers a FAILED Stripe webhook event', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue({ eventId: 'evt_fail', status: 'FAILED' });
    prisma.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    tx.payment.update.mockResolvedValue({ ...payment, status: 'PAID' });
    tx.order.findUnique.mockResolvedValue({ status: 'PENDING' });
    tx.order.updateMany.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_fail',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(result).toEqual({ received: true, duplicate: false });
    expect(tx.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'PAID', providerPaymentId: 'pi_123' } }));
  });

  it('recovers a FAILED payment from a later verified success event', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'FAILED', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    tx.payment.update.mockResolvedValue({ ...payment, status: 'PAID' });
    tx.order.findUnique.mockResolvedValue({ status: 'PENDING' });
    tx.order.updateMany.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_recover',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(tx.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'PAID', providerPaymentId: 'pi_123' } }));
  });

  it('does not confirm an ineligible parent order on success', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    tx.payment.update.mockResolvedValue({ ...payment, status: 'PAID' });
    tx.order.findUnique.mockResolvedValue({ status: 'CANCELLED' });
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_ineligible',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 1000, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await service.handleStripeWebhook(Buffer.from('{}'), 'sig');

    expect(tx.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'PAID', providerPaymentId: 'pi_123' } }));
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('rejects mismatched Stripe amounts', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PENDING', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    prisma.webhookEvent.findUnique.mockResolvedValue(null);
    prisma.webhookEvent.create.mockResolvedValue({});
    prisma.webhookEvent.update.mockResolvedValue({});
    tx.payment.findUnique.mockResolvedValue(payment);
    (provider.verifyWebhookEvent as any).mockReturnValue({
      id: 'evt_amount',
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_123', amount: 999, currency: 'usd', metadata: { orderId, paymentId } } },
    });

    const service = new PaymentsService(prisma, provider);
    await expect(service.handleStripeWebhook(Buffer.from('{}'), 'sig')).rejects.toThrow();
  });

  it('handles concurrent duplicate refund requests via unique collision', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, userId, items: [], vendorOrders: [], payments: [payment] };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.refund.findFirst.mockResolvedValue(null);
    prisma.refund.create.mockRejectedValue({ code: 'P2002' });
    prisma.refund.findFirst.mockResolvedValue({ id: 'refund-1', status: 'PENDING' });

    const service = new PaymentsService(prisma, provider);
    await expect(service.refund(userId, orderId)).rejects.toThrow();
  });

  it('retries a refund after a confirmed failure', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, userId, items: [], vendorOrders: [], payments: [payment] };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.refund.findFirst.mockResolvedValue({ id: 'refund-1', status: 'FAILED' });
    prisma.refund.updateMany.mockResolvedValue({ count: 1 });
    prisma.refund.findUnique.mockResolvedValue({ id: 'refund-1', status: 'PENDING' });
    prisma.refund.update.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.refund.findUnique.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.inventoryItem.findUnique.mockResolvedValue(null);
    (provider.createRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'succeeded' });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.refund(userId, orderId);

    expect((provider as any).createRefund).toHaveBeenCalled();
    expect(result.id).toBe('refund-1');
  });

  it('leaves a refund pending when database update fails after Stripe success', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, userId, items: [], vendorOrders: [], payments: [payment] };
    prisma.order.findUnique.mockResolvedValue(order);
    prisma.refund.findFirst.mockResolvedValue(null);
    prisma.refund.create.mockResolvedValue({ id: 'refund-1', status: 'PENDING' });
    prisma.refund.update.mockResolvedValue({ id: 'refund-1', status: 'FAILED' });
    tx.refund.findUnique.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    (provider.createRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'succeeded' });
    prisma.$transaction.mockRejectedValue(new Error('db failed'));
    prisma.$transaction.mockImplementationOnce(async () => { throw new Error('db failed'); });

    const service = new PaymentsService(prisma, provider);
    await expect(service.refund(userId, orderId)).rejects.toThrow();
    expect(prisma.refund.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }));
  });

  const reconcileRefundId = '44444444-4444-4444-8444-444444444444';

  it('reconciles an uncertain refund after Stripe confirms success', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [{ listingId: 'listing-1', quantity: 2 }], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: null, payment, order };
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'SUCCEEDED', providerRefundId: 're_1' });
    (provider.listRefunds as any).mockResolvedValue([{ providerRefundId: 're_1', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } }]);
    tx.refund.updateMany.mockResolvedValue({ count: 1 });
    tx.payment.update.mockResolvedValue({});
    tx.order.update.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('SUCCEEDED');
    expect(tx.inventoryItem.update).toHaveBeenCalledWith(expect.objectContaining({ data: { reserved: 3 } }));
    expect(tx.order.update).toHaveBeenCalled();
  });

  it('repeated reconciliation does not release inventory twice', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [{ listingId: 'listing-1', quantity: 2 }], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'SUCCEEDED', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique.mockResolvedValue(refund);

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('SUCCEEDED');
    expect((provider as any).listRefunds).not.toHaveBeenCalled();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('reconciles confirmed provider failure and preserves the row', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'FAILED', providerRefundId: 're_1' });
    (provider.retrieveRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'failed' });
    prisma.refund.updateMany.mockResolvedValue({ count: 1 });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('FAILED');
    expect(tx.payment.update).not.toHaveBeenCalled();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('leaves refund PENDING when provider outcome is still pending', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.retrieveRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'pending' });

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(prisma.refund.updateMany).not.toHaveBeenCalled();
  });

  it('leaves refund PENDING on provider lookup failure', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.retrieveRefund as any).mockRejectedValue(new Error('stripe down'));

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(prisma.refund.updateMany).not.toHaveBeenCalled();
  });

  it('handles missing providerRefundId by listing refunds for the payment intent', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [{ listingId: 'listing-1', quantity: 2 }], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: null, payment, order };
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'SUCCEEDED', providerRefundId: 're_2' });
    (provider.listRefunds as any).mockResolvedValue([{ providerRefundId: 're_2', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } }]);
    tx.refund.updateMany.mockResolvedValue({ count: 1 });
    tx.payment.update.mockResolvedValue({});
    tx.order.update.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('SUCCEEDED');
    expect((provider as any).listRefunds).toHaveBeenCalledWith('pi_123');
  });

  it('handles concurrent reconciliation attempts', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'SUCCEEDED', providerRefundId: 're_1' });
    (provider.retrieveRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'succeeded' });
    tx.refund.updateMany.mockResolvedValue({ count: 0 }); // someone else claimed it

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('SUCCEEDED');
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('rejects reconciliation for non-stripe refunds', async () => {
    const payment = { id: paymentId, orderId, provider: 'mock', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: null };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: null, payment, order };
    prisma.refund.findUnique.mockResolvedValue(refund);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
  });

  it('returns already-resolved refunds without provider calls', async () => {
    const payment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'SUCCEEDED', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique.mockResolvedValue(refund);

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);

    expect(result.status).toBe('SUCCEEDED');
    expect((provider as any).retrieveRefund).not.toHaveBeenCalled();
    expect((provider as any).listRefunds).not.toHaveBeenCalled();
  });

  const basePayment = { id: paymentId, orderId, provider: 'stripe', status: 'PAID', amount: 10, currency: 'USD', providerPaymentId: 'pi_123' };

  function makeRefund(overrides: Record<string, any> = {}): any {
    const order = { id: orderId, status: 'PENDING', items: [{ listingId: 'listing-1', quantity: 2 }], vendorOrders: [], payments: [basePayment] };
    return { id: reconcileRefundId, paymentId: basePayment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: null, payment: basePayment, order, ...overrides };
  }

  it('selects the correct metadata match among multiple refunds', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'SUCCEEDED', providerRefundId: 're_match' });
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_wrong', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: 'other', buildoraOrderId: orderId } },
      { providerRefundId: 're_match', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } },
    ]);
    tx.refund.updateMany.mockResolvedValue({ count: 1 });
    tx.payment.update.mockResolvedValue({});
    tx.order.update.mockResolvedValue({});
    tx.vendorOrder.updateMany.mockResolvedValue({});
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);
    expect(result.status).toBe('SUCCEEDED');
  });

  it('does not select arbitrarily among identical amounts', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_a', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: {} },
      { providerRefundId: 're_b', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: {} },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('leaves refund pending when no metadata matches', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: 'nope', buildoraOrderId: orderId } },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('leaves refund pending when metadata is missing', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123' },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('rejects wrong parent order metadata', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: 'wrong-order' } },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('rejects wrong buildora refund id metadata', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: 'wrong-refund', buildoraOrderId: orderId } },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('rejects wrong payment intent', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'usd', paymentIntentId: 'pi_wrong', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('rejects wrong amount or currency', async () => {
    const refund = makeRefund();
    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 999, currency: 'usd', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } },
    ]);

    const service = new PaymentsService(prisma, provider);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();

    prisma.refund.findUnique.mockResolvedValue(refund);
    (provider.listRefunds as any).mockResolvedValue([
      { providerRefundId: 're_x', status: 'succeeded', amount: 1000, currency: 'eur', paymentIntentId: 'pi_123', metadata: { buildoraRefundId: reconcileRefundId, buildoraOrderId: orderId } },
    ]);
    await expect(service.reconcileRefund(userId, reconcileRefundId)).rejects.toThrow();
    expect(tx.refund.updateMany).not.toHaveBeenCalled();
  });

  it('existing providerRefundId path remains functional', async () => {
    const payment = basePayment;
    const order = { id: orderId, status: 'PENDING', items: [], vendorOrders: [], payments: [payment] };
    const refund = { id: reconcileRefundId, paymentId: payment.id, orderId, status: 'PENDING', amount: 10, providerRefundId: 're_1', payment, order };
    prisma.refund.findUnique
      .mockResolvedValueOnce(refund)
      .mockResolvedValue({ id: reconcileRefundId, status: 'SUCCEEDED', providerRefundId: 're_1' });
    (provider.retrieveRefund as any).mockResolvedValue({ providerRefundId: 're_1', status: 'succeeded' });
    tx.refund.updateMany.mockResolvedValue({ count: 1 });

    const service = new PaymentsService(prisma, provider);
    const result: any = await service.reconcileRefund(userId, reconcileRefundId);
    expect(result.status).toBe('SUCCEEDED');
    expect((provider as any).listRefunds).not.toHaveBeenCalled();
  });
});
