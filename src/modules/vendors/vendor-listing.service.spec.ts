import { Prisma } from '../../generated/prisma/client.js';
import { VendorListingStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { VendorListingService } from './vendor-listing.service.js';

const vendorA = '11111111-1111-4111-8111-111111111111';
const vendorB = '22222222-2222-4222-8222-222222222222';
const variantId = '33333333-3333-4333-8333-333333333333';
const listingId = '44444444-4444-4444-8444-444444444444';

function harness(prisma: unknown): VendorListingService {
  return new VendorListingService(prisma as PrismaService);
}

function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: '7.10.1' });
}

describe('VendorListingService', () => {
  it('create requires existing variant', async () => {
    const prisma = {
      productVariant: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.create(vendorA, { variantId, price: 10, currency: 'USD' })).rejects.toMatchObject({
      response: { code: 'PRODUCT_NOT_FOUND' },
    });
  });

  it('create succeeds for existing variant', async () => {
    const prisma = {
      productVariant: { findUnique: vi.fn().mockResolvedValue({ id: variantId }) },
      vendorListing: {
        create: vi.fn().mockResolvedValue({
          id: listingId,
          vendorId: vendorA,
          variantId,
          status: VendorListingStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    };
    const service = harness(prisma);

    const result = await service.create(vendorA, { variantId, price: 10, currency: 'USD' });
    expect(result.id).toBe(listingId);
    expect(result.vendorId).toBe(vendorA);
  });

  it('create maps duplicate to conflict', async () => {
    const prisma = {
      productVariant: { findUnique: vi.fn().mockResolvedValue({ id: variantId }) },
      vendorListing: { create: vi.fn().mockRejectedValue(p2002()) },
    };
    const service = harness(prisma);

    await expect(service.create(vendorA, { variantId, price: 10, currency: 'USD' })).rejects.toMatchObject({
      response: { code: 'VENDOR_LISTING_CONFLICT' },
    });
  });

  it('findAll scopes by vendor', async () => {
    const prisma = {
      vendorListing: {
        findMany: vi.fn().mockResolvedValue([
          { id: listingId, vendorId: vendorA, variantId, status: VendorListingStatus.ACTIVE, createdAt: new Date(), updatedAt: new Date() },
        ]),
      },
    };
    const service = harness(prisma);

    const result = await service.findAll(vendorA);
    expect(result).toHaveLength(1);
    expect(prisma.vendorListing.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { vendorId: vendorA } }));
  });

  it('findOne returns 404 for cross-vendor access', async () => {
    const prisma = {
      vendorListing: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.findOne(vendorB, listingId)).rejects.toMatchObject({
      response: { code: 'VENDOR_LISTING_NOT_FOUND' },
    });
  });

  it('updateStatus succeeds for owner', async () => {
    const prisma = {
      vendorListing: {
        findFirst: vi.fn().mockResolvedValue({ id: listingId }),
        update: vi.fn().mockResolvedValue({
          id: listingId,
          vendorId: vendorA,
          variantId,
          status: VendorListingStatus.INACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      },
    };
    const service = harness(prisma);

    const result = await service.updateStatus(vendorA, listingId, { status: VendorListingStatus.INACTIVE });
    expect(result.status).toBe(VendorListingStatus.INACTIVE);
  });

  it('updateStatus returns 404 for cross-vendor', async () => {
    const prisma = {
      vendorListing: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.updateStatus(vendorB, listingId, { status: VendorListingStatus.INACTIVE })).rejects.toMatchObject({
      response: { code: 'VENDOR_LISTING_NOT_FOUND' },
    });
  });

  it('remove succeeds for owner', async () => {
    const prisma = {
      vendorListing: {
        findFirst: vi.fn().mockResolvedValue({ id: listingId }),
        delete: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);

    await expect(service.remove(vendorA, listingId)).resolves.toBeUndefined();
  });

  it('remove returns 404 for cross-vendor', async () => {
    const prisma = {
      vendorListing: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.remove(vendorB, listingId)).rejects.toMatchObject({
      response: { code: 'VENDOR_LISTING_NOT_FOUND' },
    });
  });
});