import { VENDOR_AUTHORIZATION_METADATA_KEY } from './vendor-authorization.constants.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { VendorShippingRateController } from './vendor-shipping-rate.controller.js';
import { VendorShippingRateService } from './vendor-shipping-rate.service.js';

const vendorA = '11111111-1111-4111-8111-111111111111';
const vendorB = '22222222-2222-4222-8222-222222222222';
const rateId = '33333333-3333-4333-8333-333333333333';

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: rateId,
    vendorId: vendorA,
    currency: 'USD',
    fee: '5.0000',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function harness(prisma: unknown): VendorShippingRateService {
  return new VendorShippingRateService(prisma as PrismaService);
}

describe('VendorShippingRateService', () => {
  it('creates or replaces the rate scoped to the route vendor', async () => {
    const prisma = {
      vendorShippingRate: {
        upsert: vi.fn().mockResolvedValue(row()),
      },
    };

    const result = await harness(prisma).upsert(vendorA, 'usd', 5);

    expect(result.fee).toBe(5);
    expect(result.currency).toBe('USD');
    expect(prisma.vendorShippingRate.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { vendorId_currency: { vendorId: vendorA, currency: 'USD' } },
      }),
    );
  });

  it('rejects a fee with more precision than the currency allows', async () => {
    const prisma = { vendorShippingRate: { upsert: vi.fn() } };

    await expect(harness(prisma).upsert(vendorA, 'USD', 10.005)).rejects.toThrow(
      /cannot be represented/,
    );
    expect(prisma.vendorShippingRate.upsert).not.toHaveBeenCalled();
  });

  it('rejects an unknown currency code', async () => {
    const prisma = { vendorShippingRate: { upsert: vi.fn() } };

    await expect(harness(prisma).upsert(vendorA, 'ZZZ', 5)).rejects.toThrow(/ISO 4217/);
    expect(prisma.vendorShippingRate.upsert).not.toHaveBeenCalled();
  });

  it('lists only the route vendor rates', async () => {
    const prisma = {
      vendorShippingRate: {
        findMany: vi.fn().mockResolvedValue([row()]),
      },
    };

    const result = await harness(prisma).list(vendorA);

    expect(result).toHaveLength(1);
    expect(prisma.vendorShippingRate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { vendorId: vendorA } }),
    );
  });

  it('deletes only a rate owned by the route vendor', async () => {
    const prisma = {
      vendorShippingRate: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };

    await expect(harness(prisma).remove(vendorB, 'USD')).rejects.toMatchObject({
      response: { code: 'VENDOR_SHIPPING_RATE_NOT_FOUND' },
    });
    expect(prisma.vendorShippingRate.deleteMany).toHaveBeenCalledWith({
      where: { vendorId: vendorB, currency: 'USD' },
    });
  });
});

function handlerRequirement(name: 'list' | 'upsert' | 'remove'): unknown {
  const handler = Object.getOwnPropertyDescriptor(
    VendorShippingRateController.prototype,
    name,
  )?.value as object;
  return Reflect.getMetadata(VENDOR_AUTHORIZATION_METADATA_KEY, handler);
}

describe('VendorShippingRateController authorization', () => {
  it('uses vendor.read for GET and vendor.update for mutations', () => {
    expect(handlerRequirement('list')).toEqual({ kind: 'permission', permissionKey: 'vendor.read' });
    expect(handlerRequirement('upsert')).toEqual({ kind: 'permission', permissionKey: 'vendor.update' });
    expect(handlerRequirement('remove')).toEqual({ kind: 'permission', permissionKey: 'vendor.update' });
  });

  it('does not stack a class-level requirement that would conflict', () => {
    expect(
      Reflect.getMetadata(VENDOR_AUTHORIZATION_METADATA_KEY, VendorShippingRateController),
    ).toBeUndefined();
  });
});
