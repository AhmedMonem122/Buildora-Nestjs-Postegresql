import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import { OrdersService } from './orders.service.js';

function makePrisma(): { prisma: any; tx: any } {
  const tx: any = {
    order: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    payment: { update: vi.fn(), updateMany: vi.fn(), count: vi.fn().mockResolvedValue(0) },
    paymentAttempt: { findFirst: vi.fn().mockResolvedValue(null) },
    refund: { findFirst: vi.fn(), create: vi.fn() },
    vendorOrder: { updateMany: vi.fn() },
    inventoryItem: { findUnique: vi.fn(), update: vi.fn() },
    couponRedemption: {
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'order-1', status: 'PENDING' }]),
  };
  const prisma: any = { ...tx, $transaction: vi.fn(async (cb: any) => cb(tx)) };
  return { prisma, tx };
}

const VENDOR_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VENDOR_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LISTING_A = '11111111-1111-4111-8111-111111111111';
const LISTING_A2 = '11111112-1111-4111-8111-111111111111';
const LISTING_B = '22222222-2222-4222-8222-222222222222';

interface ItemInput {
  listingId: string;
  vendorId: string;
  price: string;
  quantity: number;
  currency?: string;
  inventory?: { quantity: number; reserved: number } | null;
}

function cartItem(input: ItemInput): any {
  return {
    id: `cart-item-${input.listingId}`,
    listingId: input.listingId,
    quantity: input.quantity,
    listing: {
      id: input.listingId,
      vendorId: input.vendorId,
      status: 'ACTIVE',
      price: new Prisma.Decimal(input.price),
      currency: input.currency ?? 'USD',
      inventory: input.inventory === undefined ? { quantity: 50, reserved: 0 } : input.inventory,
      variant: { product: { name: 'Widget' } },
    },
  };
}

function cartOf(items: any[]): any {
  return { id: 'cart-1', items };
}

function activeCoupon(overrides: Record<string, any> = {}): any {
  return {
    id: 'coupon-1',
    code: 'TEN',
    status: 'ACTIVE',
    discountType: 'PERCENTAGE',
    discountValue: new Prisma.Decimal('10.0000'),
    maxRedemptions: null,
    redemptionCount: 0,
    perUserLimit: null,
    startsAt: null,
    endsAt: null,
    ...overrides,
  };
}

function makeCheckoutTx(): { prisma: any; tx: any } {
  const tx: any = {
    cart: { findUnique: vi.fn() },
    coupon: { findUnique: vi.fn(), update: vi.fn() },
    couponRedemption: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    vendorShippingRate: { findMany: vi.fn().mockResolvedValue([]) },
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn().mockResolvedValue([]),
    order: {
      create: vi.fn().mockResolvedValue({ id: 'order-1' }),
      update: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue({ id: 'order-1', status: 'PENDING' }),
    },
    vendorOrder: {
      create: vi.fn(async ({ data }: any) => ({
        id: data.vendorId === VENDOR_A ? 'vo-a' : 'vo-b',
      })),
      update: vi.fn().mockResolvedValue({}),
    },
    orderItem: { create: vi.fn().mockResolvedValue({}) },
    cartItem: { deleteMany: vi.fn() },
    payment: { create: vi.fn() },
  };
  const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
  return { prisma, tx };
}

function serviceFor(prisma: any): OrdersService {
  return new OrdersService(
    prisma,
    { getOrThrow: vi.fn(() => ({ provider: 'mock' })) } as any,
    { refund: vi.fn() } as any,
  );
}

function lastOrderUpdate(tx: any): any {
  return tx.order.update.mock.calls[tx.order.update.mock.calls.length - 1][0].data;
}

function vendorOrderUpdates(tx: any): Record<string, any> {
  return Object.fromEntries(
    tx.vendorOrder.update.mock.calls.map(([arg]: any[]) => [arg.where.id, arg.data]),
  );
}

describe('OrdersService', () => {
  let prisma: any;
  let tx: any;
  let paymentsService: any;

  beforeEach(() => {
    const made = makePrisma();
    prisma = made.prisma;
    tx = made.tx;
    paymentsService = {
      refund: vi.fn(),
      cancelPaymentIntent: vi.fn().mockResolvedValue({ outcome: 'canceled', status: 'canceled' }),
      resolvePendingPaymentIntent: vi.fn().mockResolvedValue('pi_recovered'),
    };
  });

  it('uses the real payment refund path when cancelling a Stripe-paid order', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ status: 'PAID', provider: 'stripe' }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    paymentsService.refund.mockResolvedValue({ status: 'SUCCEEDED' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    const result: any = await service.cancelOrder('user-1', 'order-1');

    expect(paymentsService.refund).toHaveBeenCalledWith('user-1', 'order-1', 'Order cancelled before shipment.');
    expect(prisma.refund.create).not.toHaveBeenCalled();
    expect(result.status).toBe('CANCELLED');
  });

  it('preserves deterministic mock refund behavior', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst.mockResolvedValue(null);
    tx.refund.create.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(paymentsService.refund).not.toHaveBeenCalled();
    expect(tx.refund.create).toHaveBeenCalled();
  });

  it('reuses an existing refund instead of creating another', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.refund.create).not.toHaveBeenCalled();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('retrieves the existing refund after a P2002 collision', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.refund.create.mockRejectedValue({ code: 'P2002' });
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.refund.create).toHaveBeenCalled();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('propagates unrelated refund creation errors', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst.mockResolvedValue(null);
    tx.refund.create.mockRejectedValue(new Error('database unavailable'));

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toThrow('database unavailable');
  });

  it('does not release inventory twice for repeated cancellation', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [{ listingId: 'listing-1', quantity: 2 }],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ ...order, status: 'CANCELLED' });
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst.mockResolvedValue(null);
    tx.refund.create.mockResolvedValue({ id: 'refund-1', status: 'SUCCEEDED' });
    tx.inventoryItem.findUnique.mockResolvedValue({ reserved: 5 });
    tx.inventoryItem.update.mockResolvedValue({});

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.inventoryItem.update).toHaveBeenCalledTimes(1);
  });

  it('releases coupon usage when a pending order is cancelled before payment', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'mock' }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.couponRedemption.updateMany).toHaveBeenCalledWith({
      where: { id: 'redemption-1', status: 'ACTIVE' },
      data: { status: 'RELEASED', releasedAt: expect.any(Date) },
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('does not release coupon usage twice when cancellation is repeated', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'mock' }],
      vendorOrders: [],
    };
    prisma.order.findFirst
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ ...order, status: 'CANCELLED' });
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.couponRedemption.findFirst
      .mockResolvedValueOnce({ id: 'redemption-1', couponId: 'coupon-1' })
      .mockResolvedValue(null);
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.couponRedemption.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('does not release coupon usage when a mock refund is not confirmed', async () => {
    const order = {
      id: 'order-1',
      status: 'CONFIRMED',
      items: [],
      payments: [{ id: 'payment-1', status: 'PAID', provider: 'mock', amount: 10 }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    tx.refund.findFirst.mockResolvedValue({ id: 'refund-1', status: 'PENDING' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
  });

  it('cancels the Stripe PaymentIntent before releasing coupon usage', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [
        { id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: 'pi_1' },
      ],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    paymentsService.cancelPaymentIntent.mockResolvedValue({ outcome: 'canceled', status: 'canceled' });
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(paymentsService.cancelPaymentIntent).toHaveBeenCalledWith('pi_1');
    expect(tx.payment.updateMany).toHaveBeenCalledWith({
      where: { orderId: 'order-1', status: 'PENDING' },
      data: { status: 'FAILED' },
    });
    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: { id: 'order-1', status: { in: ['PENDING', 'CONFIRMED'] } },
      data: { status: 'CANCELLED' },
    });
    expect(tx.couponRedemption.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('does not release coupon usage when the PaymentIntent already succeeded', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [
        { id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: 'pi_1' },
      ],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    paymentsService.cancelPaymentIntent.mockResolvedValue({ outcome: 'succeeded', status: 'succeeded' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'ORDER_PAYMENT_ALREADY_SUCCEEDED' },
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
    expect(tx.order.updateMany).not.toHaveBeenCalled();
  });

  it('keeps the redemption ACTIVE when provider cancellation is unconfirmed', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [
        { id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: 'pi_1' },
      ],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    paymentsService.cancelPaymentIntent.mockResolvedValue({ outcome: 'uncertain', status: 'processing' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'PAYMENT_CANCELLATION_UNCONFIRMED' },
    });

    expect(tx.payment.updateMany).not.toHaveBeenCalled();
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
  });

  it('rejects cancellation when a local payment became paid concurrently', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'mock' }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    tx.payment.count.mockResolvedValueOnce(1);

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'ORDER_STATE_CHANGED' },
    });

    expect(tx.order.updateMany).not.toHaveBeenCalled();
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a stale cancellation when the conditional order update matches no row', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'mock' }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    tx.order.updateMany.mockResolvedValue({ count: 0 });
    tx.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CONFIRMED' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'ORDER_STATE_CHANGED' },
    });

    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
    expect(tx.inventoryItem.update).not.toHaveBeenCalled();
  });

  it('treats a second cancellation attempt as a no-op', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: 'pi_1' }],
      vendorOrders: [],
    };
    prisma.order.findFirst
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({ ...order, status: 'CANCELLED' });
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    paymentsService.cancelPaymentIntent.mockResolvedValue({ outcome: 'canceled', status: 'canceled' });
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');
    await service.cancelOrder('user-1', 'order-1');

    expect(paymentsService.cancelPaymentIntent).toHaveBeenCalledTimes(1);
    expect(tx.couponRedemption.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('recovers and cancels an unresolved PaymentIntent before releasing coupon usage', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [
        {
          id: 'payment-1',
          status: 'PENDING',
          provider: 'stripe',
          providerPaymentId: null,
          attempts: [{ id: 'attempt-1', status: 'PENDING' }],
        },
      ],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    prisma.order.findUnique.mockResolvedValue({ id: 'order-1', status: 'CANCELLED' });
    paymentsService.resolvePendingPaymentIntent.mockResolvedValue('pi_recovered');
    paymentsService.cancelPaymentIntent.mockResolvedValue({ outcome: 'canceled', status: 'canceled' });
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await service.cancelOrder('user-1', 'order-1');

    expect(paymentsService.resolvePendingPaymentIntent).toHaveBeenCalledWith('payment-1');
    expect(paymentsService.cancelPaymentIntent).toHaveBeenCalledWith('pi_recovered');
    expect(tx.couponRedemption.updateMany).toHaveBeenCalledTimes(1);
  });

  it('does not release coupon usage while a payment initiation appears in the transaction', async () => {
    const order = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'mock' }],
      vendorOrders: [],
    };
    prisma.order.findFirst.mockResolvedValue(order);
    tx.paymentAttempt.findFirst.mockResolvedValue({ id: 'attempt-race', status: 'PENDING' });

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'PAYMENT_CANCELLATION_UNCONFIRMED' },
    });

    expect(tx.order.updateMany).not.toHaveBeenCalled();
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
  });

  it('does not release coupon usage when an uncancelled intent appears after the preflight', async () => {
    const orderWithoutIntent = {
      id: 'order-1',
      status: 'PENDING',
      items: [],
      payments: [{ id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: null }],
      vendorOrders: [],
    };
    const orderWithIntent = {
      ...orderWithoutIntent,
      payments: [
        { id: 'payment-1', status: 'PENDING', provider: 'stripe', providerPaymentId: 'pi_race' },
      ],
    };
    prisma.order.findFirst
      .mockResolvedValueOnce(orderWithoutIntent)
      .mockResolvedValueOnce(orderWithIntent);

    const service = new (OrdersService as any)(prisma, { getOrThrow: vi.fn() }, paymentsService);
    await expect(service.cancelOrder('user-1', 'order-1')).rejects.toMatchObject({
      response: { code: 'PAYMENT_CANCELLATION_UNCONFIRMED' },
    });

    expect(paymentsService.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
  });

  describe('checkout inventory reservation', () => {
    it('reserves stock with a conditional update and creates the order', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 2 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);

      const result: any = await serviceFor(prisma).checkout('user-1', {});

      expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING', currency: 'USD' }) }),
      );
      expect(result).toMatchObject({ id: 'order-1' });
    });

    it('rejects checkout when the atomic reservation cannot acquire stock', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 2 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.$executeRaw.mockResolvedValue(0);

      await expect(serviceFor(prisma).checkout('user-1', {})).rejects.toThrow('Insufficient stock');
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it('propagates a later failure so the surrounding transaction rolls back', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.payment.create.mockRejectedValue(new Error('db failed'));

      await expect(serviceFor(prisma).checkout('user-1', {})).rejects.toThrow('db failed');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('lets only one of two concurrent reservations take the last units', async () => {
      // Mocked model of the conditional UPDATE: stock is decremented only when
      // enough units remain. This exercises the code path, not PostgreSQL.
      let stock = 3;
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 2 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.$executeRaw.mockImplementation(async (_strings: unknown, quantity: number) => {
        if (stock >= quantity) {
          stock -= quantity;
          return 1;
        }
        return 0;
      });

      const service = serviceFor(prisma);
      const results = await Promise.allSettled([
        service.checkout('user-1', {}),
        service.checkout('user-1', {}),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(stock).toBe(1);
    });
  });

  describe('vendor-defined shipping fees', () => {
    it('rejects checkout when the vendor has no rate for the order currency', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([]);

      await expect(serviceFor(prisma).checkout('user-1', {})).rejects.toMatchObject({
        response: { code: 'VENDOR_SHIPPING_RATE_MISSING' },
      });
      expect(tx.order.create).not.toHaveBeenCalled();
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    });

    it('uses the server rate and ignores a client-supplied shipping amount', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 2 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);

      await serviceFor(prisma).checkout('user-1', {
        couponCode: undefined,
        shippingFees: [{ vendorId: VENDOR_A, amount: 0 }],
      } as never);

      expect(tx.vendorOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ shippingFee: new Prisma.Decimal('5') }),
        }),
      );
      expect(Number(lastOrderUpdate(tx).shippingTotal)).toBe(5);
      expect(Number(lastOrderUpdate(tx).total)).toBe(25);
    });

    it('charges the vendor fee once per VendorOrder, not once per item', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([
          cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 }),
          cartItem({ listingId: LISTING_A2, vendorId: VENDOR_A, price: '20.0000', quantity: 1 }),
        ]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);

      await serviceFor(prisma).checkout('user-1', {});

      expect(tx.vendorOrder.create).toHaveBeenCalledTimes(1);
      expect(Number(lastOrderUpdate(tx).shippingTotal)).toBe(5);
      expect(Number(lastOrderUpdate(tx).total)).toBe(35);
    });

    it('normalizes a lowercase listing currency before the rate lookup', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([
          cartItem({
            listingId: LISTING_A,
            vendorId: VENDOR_A,
            price: '10.0000',
            quantity: 1,
            currency: 'usd',
          }),
        ]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);

      await serviceFor(prisma).checkout('user-1', {});

      expect(tx.vendorShippingRate.findMany).toHaveBeenCalledWith({
        where: { vendorId: { in: [VENDOR_A] }, currency: 'USD' },
      });
      expect(tx.order.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ currency: 'USD' }) }),
      );
      expect(tx.vendorOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ currency: 'USD' }) }),
      );
    });

    it('sets the parent shipping total to the sum of VendorOrder fees', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([
          cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 }),
          cartItem({ listingId: LISTING_B, vendorId: VENDOR_B, price: '20.0000', quantity: 1 }),
        ]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
        { vendorId: VENDOR_B, currency: 'USD', fee: new Prisma.Decimal('7.2500') },
      ]);

      await serviceFor(prisma).checkout('user-1', {});

      const data = lastOrderUpdate(tx);
      expect(Number(data.shippingTotal)).toBe(12.25);
      expect(Number(data.total)).toBe(42.25);
      const created = tx.vendorOrder.create.mock.calls.map(([arg]: any[]) => arg.data.shippingFee);
      expect(created.map((fee: Prisma.Decimal) => Number(fee))).toEqual([5, 7.25]);
    });
  });

  describe('currency-aware coupon allocation', () => {
    it('splits a percentage coupon so parent and vendor totals reconcile exactly', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([
          cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '33.3300', quantity: 1 }),
          cartItem({ listingId: LISTING_B, vendorId: VENDOR_B, price: '66.6700', quantity: 1 }),
        ]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
        { vendorId: VENDOR_B, currency: 'USD', fee: new Prisma.Decimal('7.2500') },
      ]);
      tx.coupon.findUnique.mockResolvedValue({
        id: 'coupon-1',
        code: 'TEN',
        status: 'ACTIVE',
        discountType: 'PERCENTAGE',
        discountValue: new Prisma.Decimal('10.0000'),
        maxRedemptions: null,
        redemptionCount: 0,
        startsAt: null,
        endsAt: null,
      });

      await serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' });

      const updates = vendorOrderUpdates(tx);
      expect(Number(updates['vo-a'].discountAmount)).toBe(3.33);
      expect(Number(updates['vo-a'].total)).toBe(35);
      expect(Number(updates['vo-b'].discountAmount)).toBe(6.67);
      expect(Number(updates['vo-b'].total)).toBe(67.25);

      const data = lastOrderUpdate(tx);
      expect(Number(data.discountTotal)).toBe(10);
      expect(Number(data.shippingTotal)).toBe(12.25);
      expect(Number(data.total)).toBe(102.25);
      expect(Number(updates['vo-a'].total) + Number(updates['vo-b'].total)).toBe(102.25);
    });

    it('rejects a coupon whose discount exceeds the eligible product amount', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue({
        id: 'coupon-1',
        code: 'BIG',
        status: 'ACTIVE',
        discountType: 'FIXED_AMOUNT',
        discountValue: new Prisma.Decimal('10.0100'),
        maxRedemptions: null,
        redemptionCount: 0,
        startsAt: null,
        endsAt: null,
      });

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'BIG' })).rejects.toThrow(
        'Coupon discount exceeds eligible amount.',
      );
      expect(tx.order.create).not.toHaveBeenCalled();
    });

    it('claims the coupon with a conditional atomic update', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue({
        id: 'coupon-1',
        code: 'TEN',
        status: 'ACTIVE',
        discountType: 'PERCENTAGE',
        discountValue: new Prisma.Decimal('10.0000'),
        maxRedemptions: 2,
        redemptionCount: 1,
        startsAt: null,
        endsAt: null,
      });

      await serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' });

      const claim = tx.$executeRaw.mock.calls[1][0].join(' ');
      expect(claim).toContain('UPDATE coupons');
      expect(claim).toContain('redemption_count = redemption_count + 1');
      expect(claim).toContain('redemption_count < max_redemptions');
      expect(tx.couponRedemption.create).toHaveBeenCalledTimes(1);
    });

    it('rejects the coupon when the atomic global claim loses the last redemption', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue({
        id: 'coupon-1',
        code: 'ONE',
        status: 'ACTIVE',
        discountType: 'PERCENTAGE',
        discountValue: new Prisma.Decimal('10.0000'),
        maxRedemptions: 1,
        redemptionCount: 0,
        startsAt: null,
        endsAt: null,
      });
      // Inventory reservation succeeds; the coupon claim finds the limit used.
      tx.$executeRaw.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'ONE' })).rejects.toThrow(
        'Coupon redemption limit reached.',
      );
      expect(tx.couponRedemption.create).not.toHaveBeenCalled();
    });

    it('does not lock or count when perUserLimit is null', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: null }));

      await serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' });

      expect(tx.$queryRaw).not.toHaveBeenCalled();
      expect(tx.couponRedemption.count).not.toHaveBeenCalled();
      expect(tx.couponRedemption.create).toHaveBeenCalledTimes(1);
    });

    it('holds the coupon/user advisory lock and counts only active redemptions', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: 2 }));
      tx.couponRedemption.count.mockResolvedValue(1);

      await serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' });

      const lock = tx.$queryRaw.mock.calls[0][0].join(' ');
      expect(lock).toContain('pg_advisory_xact_lock');
      expect(lock).toContain('hashtextextended');
      expect(tx.couponRedemption.count).toHaveBeenCalledWith({
        where: { couponId: 'coupon-1', userId: 'user-1', status: 'ACTIVE' },
      });
      expect(tx.couponRedemption.create).toHaveBeenCalledTimes(1);
    });

    it('allows a per-user limit greater than one when the user is below it', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: 3 }));
      tx.couponRedemption.count.mockResolvedValue(2);

      await serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' });

      expect(tx.couponRedemption.create).toHaveBeenCalledTimes(1);
    });

    it('rejects at the configured per-user limit of one', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: 1 }));
      tx.couponRedemption.count.mockResolvedValue(1);

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' })).rejects.toThrow(
        'Coupon per-user redemption limit reached.',
      );
      expect(tx.couponRedemption.create).not.toHaveBeenCalled();
    });

    it('rejects at a per-user limit greater than one', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: 2 }));
      tx.couponRedemption.count.mockResolvedValue(2);

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' })).rejects.toThrow(
        'Coupon per-user redemption limit reached.',
      );
      expect(tx.couponRedemption.create).not.toHaveBeenCalled();
    });

    it('rolls back the redemption claim when a later checkout step fails', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon({ perUserLimit: 1 }));
      tx.payment.create.mockRejectedValue(new Error('db failed'));

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' })).rejects.toThrow(
        'db failed',
      );
      expect(tx.couponRedemption.create).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('rejects a duplicate coupon/order redemption safely', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0000', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);
      tx.coupon.findUnique.mockResolvedValue(activeCoupon());
      tx.couponRedemption.create.mockRejectedValue({ code: 'P2002' });

      await expect(serviceFor(prisma).checkout('user-1', { couponCode: 'TEN' })).rejects.toThrow(
        'Coupon redemption already recorded for this order.',
      );
    });

    it('rejects a listing price that is not representable in the order currency', async () => {
      const { prisma, tx } = makeCheckoutTx();
      tx.cart.findUnique.mockResolvedValue(
        cartOf([cartItem({ listingId: LISTING_A, vendorId: VENDOR_A, price: '10.0050', quantity: 1 })]),
      );
      tx.vendorShippingRate.findMany.mockResolvedValue([
        { vendorId: VENDOR_A, currency: 'USD', fee: new Prisma.Decimal('5.0000') },
      ]);

      await expect(serviceFor(prisma).checkout('user-1', {})).rejects.toThrow(
        /cannot be represented/,
      );
      expect(tx.order.create).not.toHaveBeenCalled();
    });
  });
});
