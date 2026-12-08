import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdersService } from './orders.service.js';

function makePrisma(): { prisma: any; tx: any } {
  const tx: any = {
    order: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    payment: { update: vi.fn(), updateMany: vi.fn() },
    refund: { findFirst: vi.fn(), create: vi.fn() },
    vendorOrder: { updateMany: vi.fn() },
    inventoryItem: { findUnique: vi.fn(), update: vi.fn() },
  };
  const prisma: any = { ...tx, $transaction: vi.fn(async (cb: any) => cb(tx)) };
  return { prisma, tx };
}

describe('OrdersService', () => {
  let prisma: any;
  let tx: any;
  let paymentsService: any;

  beforeEach(() => {
    const made = makePrisma();
    prisma = made.prisma;
    tx = made.tx;
    paymentsService = { refund: vi.fn() };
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
});