import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { InventoryService } from './inventory.service.js';

const vendorA = '11111111-1111-4111-8111-111111111111';
const vendorB = '22222222-2222-4222-8222-222222222222';
const listingId = '33333333-3333-4333-8333-333333333333';

function makePrisma(tx: any, listingOwned = true): any {
  return {
    vendorListing: { findFirst: vi.fn().mockResolvedValue(listingOwned ? { id: listingId } : null) },
    inventoryItem: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };
}

function harness(prisma: any): InventoryService {
  return new InventoryService(prisma as PrismaService);
}

describe('InventoryService', () => {
  it('get returns 404 when listing not owned', async () => {
    const prisma = makePrisma({}, false);
    const service = harness(prisma);
    await expect(service.get(vendorB, listingId)).rejects.toMatchObject({
      response: { code: 'VENDOR_LISTING_NOT_FOUND' },
    });
  });

  it('get returns 404 when inventory missing', async () => {
    const prisma = makePrisma({ $queryRaw: vi.fn() }, true);
    prisma.inventoryItem.findUnique.mockResolvedValue(null);
    const service = harness(prisma);
    await expect(service.get(vendorA, listingId)).rejects.toMatchObject({
      response: { code: 'INVENTORY_NOT_FOUND' },
    });
  });

  it('set creates inventory', async () => {
    const created = { id: 'inv1', listingId, quantity: 10, reserved: 0, createdAt: new Date(), updatedAt: new Date() };
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      inventoryItem: {
        create: vi.fn().mockResolvedValue(created),
        update: vi.fn(),
      },
    };
    const prisma = makePrisma(tx, true);
    const service = harness(prisma);

    const result = await service.set(vendorA, listingId, { quantity: 10 });
    expect(result.quantity).toBe(10);
  });

  it('set rejects quantity below reserved', async () => {
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'inv1', quantity: 5, reserved: 5 }]),
      inventoryItem: { create: vi.fn(), update: vi.fn() },
    };
    const prisma = makePrisma(tx, true);
    const service = harness(prisma);

    await expect(service.set(vendorA, listingId, { quantity: 3 })).rejects.toMatchObject({
      response: { code: 'INVENTORY_INVALID' },
    });
  });

  it('adjust creates when missing and delta positive', async () => {
    const created = { id: 'inv1', listingId, quantity: 5, reserved: 0, createdAt: new Date(), updatedAt: new Date() };
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      inventoryItem: {
        create: vi.fn().mockResolvedValue(created),
        update: vi.fn(),
      },
    };
    const prisma = makePrisma(tx, true);
    const service = harness(prisma);

    const result = await service.adjust(vendorA, listingId, { delta: 5 });
    expect(result.quantity).toBe(5);
  });

  it('adjust rejects negative result', async () => {
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'inv1', quantity: 2, reserved: 0 }]),
      inventoryItem: { create: vi.fn(), update: vi.fn() },
    };
    const prisma = makePrisma(tx, true);
    const service = harness(prisma);

    await expect(service.adjust(vendorA, listingId, { delta: -5 })).rejects.toMatchObject({
      response: { code: 'INVENTORY_INVALID' },
    });
  });
});