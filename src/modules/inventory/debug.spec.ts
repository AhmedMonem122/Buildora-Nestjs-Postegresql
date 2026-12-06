import { InventoryService } from './inventory.service.js';

const listingId = '33333333-3333-4333-8333-333333333333';

describe('debug', () => {
  it('x', async () => {
    const created = { id: 'inv1', listingId, quantity: 5, reserved: 0, createdAt: new Date(), updatedAt: new Date() };
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      inventoryItem: {
        create: vi.fn().mockResolvedValue(created),
      },
    };
    const prisma: any = {
      vendorListing: { findFirst: vi.fn().mockResolvedValue({ id: listingId }) },
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    };
    const service = new InventoryService(prisma);
    const result = await service.adjust('11111111-1111-4111-8111-111111111111', listingId, { delta: 5 });
    console.log('RESULT', result);
  });
});
