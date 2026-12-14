import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { CouponsService } from './coupons.service.js';

const COUPON_ID = '11111111-1111-4111-8111-111111111111';

function makePrisma(overrides: Record<string, any> = {}): any {
  const existing = {
    id: COUPON_ID,
    code: 'SAVE10',
    status: 'ACTIVE',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const prisma: any = {
    coupon: {
      findMany: vi.fn().mockResolvedValue([existing]),
      create: vi.fn().mockResolvedValue({ ...existing, ...overrides.created }),
      findUnique: vi.fn().mockResolvedValue(existing),
      update: vi.fn().mockResolvedValue({ ...existing, ...overrides.updated }),
    },
  };
  return { prisma, existing };
}

function serviceFor(prisma: any): CouponsService {
  return new CouponsService(prisma);
}

describe('CouponsService', () => {
  let prisma: any;
  let service: CouponsService;

  beforeEach(() => {
    const { prisma: p } = makePrisma();
    prisma = p;
    service = serviceFor(prisma);
  });

  it('lists coupons ordered by creation date', async () => {
    const result = await service.list();
    expect(result).toHaveLength(1);
    expect(prisma.coupon.findMany).toHaveBeenCalledWith({ orderBy: { createdAt: 'desc' } });
  });

  it('creates a coupon as ACTIVE with the provided fields', async () => {
    const result = (await service.create({
      code: 'WELCOME',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      maxRedemptions: 100,
      perUserLimit: 1,
      startsAt: new Date('2026-01-01T00:00:00.000Z'),
      endsAt: new Date('2026-12-31T23:59:59.999Z'),
    })) as { status: string };
    expect(result.status).toBe('ACTIVE');
    expect(prisma.coupon.create).toHaveBeenCalledWith({
      data: {
        code: 'WELCOME',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        maxRedemptions: 100,
        perUserLimit: 1,
        startsAt: expect.any(Date),
        endsAt: expect.any(Date),
        status: 'ACTIVE',
      },
    });
  });

  it('deactivates an existing coupon', async () => {
    const result = await service.deactivate(COUPON_ID);
    expect(prisma.coupon.findUnique).toHaveBeenCalledWith({ where: { id: COUPON_ID } });
    expect(prisma.coupon.update).toHaveBeenCalledWith({
      where: { id: COUPON_ID },
      data: { status: 'INACTIVE' },
    });
    expect(result).toBeDefined();
  });

  it('throws NotFound when deactivating a missing coupon', async () => {
    prisma.coupon.findUnique.mockResolvedValueOnce(null);
    await expect(service.deactivate('missing-coupon')).rejects.toBeInstanceOf(NotFoundException);
  });
});
