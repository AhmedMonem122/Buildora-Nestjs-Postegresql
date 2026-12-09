import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ShippingService } from './shipping.service.js';

const vendorId = '11111111-1111-4111-8111-111111111111';
const vendorOrderId = '22222222-2222-4222-8222-222222222222';
const orderId = '33333333-3333-4333-8333-333333333333';

function harness(prisma: unknown): ShippingService {
  return new ShippingService(prisma as PrismaService);
}

function vendorOrder(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: vendorOrderId, vendorId, orderId, status: 'CONFIRMED', order: { status: 'CONFIRMED' }, ...overrides };
}

describe('ShippingService', () => {
  it('rejects shipment creation for an unpaid vendor order', async () => {
    const prisma = {
      vendorOrder: { findFirst: vi.fn().mockResolvedValue(vendorOrder({ status: 'PENDING', order: { status: 'PENDING' } })) },
      shipment: { findUnique: vi.fn(), create: vi.fn() },
    };

    await expect(harness(prisma).create(vendorId, vendorOrderId)).rejects.toThrow('not eligible');
    expect(prisma.shipment.create).not.toHaveBeenCalled();
  });

  it('rejects shipment creation for a cancelled vendor order', async () => {
    const prisma = {
      vendorOrder: { findFirst: vi.fn().mockResolvedValue(vendorOrder({ status: 'CANCELLED', order: { status: 'CANCELLED' } })) },
      shipment: { findUnique: vi.fn(), create: vi.fn() },
    };

    await expect(harness(prisma).create(vendorId, vendorOrderId)).rejects.toThrow('cancelled');
    expect(prisma.shipment.create).not.toHaveBeenCalled();
  });

  it('creates a shipment for a confirmed vendor and parent order', async () => {
    const prisma = {
      vendorOrder: { findFirst: vi.fn().mockResolvedValue(vendorOrder()) },
      shipment: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'shipment-1', status: 'PENDING' }),
      },
    };

    const result: any = await harness(prisma).create(vendorId, vendorOrderId, 'Carrier');
    expect(result.status).toBe('PENDING');
    expect(prisma.shipment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING' }) }),
    );
  });

  it('rejects SHIPPED for a cancelled order', async () => {
    const prisma = {
      vendorOrder: { findFirst: vi.fn().mockResolvedValue(vendorOrder({ status: 'CANCELLED', order: { status: 'CANCELLED' } })) },
      shipment: { findUnique: vi.fn() },
    };

    await expect(harness(prisma).updateStatus(vendorId, vendorOrderId, 'SHIPPED')).rejects.toThrow('cancelled');
    expect(prisma.shipment.findUnique).not.toHaveBeenCalled();
  });

  it('rejects DELIVERED for an unpaid order', async () => {
    const prisma = {
      vendorOrder: {
        findFirst: vi.fn().mockResolvedValue(vendorOrder({ status: 'PENDING', order: { status: 'PENDING' } })),
      },
      shipment: { findUnique: vi.fn().mockResolvedValue({ status: 'SHIPPED' }), update: vi.fn() },
      vendorOrderUpdate: vi.fn(),
    };

    await expect(harness(prisma).updateStatus(vendorId, vendorOrderId, 'DELIVERED')).rejects.toThrow('shippable');
    expect(prisma.shipment.update).not.toHaveBeenCalled();
  });

  it('rejects DELIVERED before SHIPPED', async () => {
    const prisma = {
      vendorOrder: { findFirst: vi.fn().mockResolvedValue(vendorOrder()) },
      shipment: { findUnique: vi.fn().mockResolvedValue({ status: 'PENDING' }), update: vi.fn() },
    };

    await expect(harness(prisma).updateStatus(vendorId, vendorOrderId, 'DELIVERED')).rejects.toThrow('shipped before delivery');
    expect(prisma.shipment.update).not.toHaveBeenCalled();
  });

  it('fulfils the vendor order and completes the parent order on valid delivery', async () => {
    const prisma = {
      vendorOrder: {
        findFirst: vi.fn().mockResolvedValue(vendorOrder()),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      shipment: { findUnique: vi.fn().mockResolvedValue({ status: 'SHIPPED' }), update: vi.fn().mockResolvedValue({ status: 'DELIVERED' }) },
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: orderId,
          status: 'CONFIRMED',
          vendorOrders: [{ id: vendorOrderId, status: 'FULFILLED' }],
        }),
        update: vi.fn().mockResolvedValue({ status: 'COMPLETED' }),
      },
    };

    await harness(prisma).updateStatus(vendorId, vendorOrderId, 'DELIVERED');

    expect(prisma.vendorOrder.updateMany).toHaveBeenCalledWith({
      where: { id: vendorOrderId, status: 'CONFIRMED' },
      data: { status: 'FULFILLED' },
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: { status: 'COMPLETED' },
    });
  });

  it('does not complete the parent order while another vendor order is open', async () => {
    const prisma = {
      vendorOrder: {
        findFirst: vi.fn().mockResolvedValue(vendorOrder()),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      shipment: { findUnique: vi.fn().mockResolvedValue({ status: 'SHIPPED' }), update: vi.fn().mockResolvedValue({ status: 'DELIVERED' }) },
      order: {
        findUnique: vi.fn().mockResolvedValue({
          id: orderId,
          status: 'CONFIRMED',
          vendorOrders: [
            { id: vendorOrderId, status: 'FULFILLED' },
            { id: 'other-vendor-order', status: 'CONFIRMED' },
          ],
        }),
        update: vi.fn(),
      },
    };

    await harness(prisma).updateStatus(vendorId, vendorOrderId, 'DELIVERED');

    expect(prisma.order.update).not.toHaveBeenCalled();
  });
});
