import { ProductStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ProductVariantService } from './product-variant.service.js';

const idA = '11111111-1111-4111-8111-111111111111';
const idB = '22222222-2222-4222-8222-222222222222';
const idC = '33333333-3333-4333-8333-333333333333';

function harness(prisma: any): ProductVariantService {
  return new ProductVariantService(prisma as PrismaService);
}

describe('ProductVariantService', () => {
  it('setDefiningAttributes rejects attributes not assigned to primary category', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.DRAFT }) },
      categoryAttribute: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = harness(prisma);

    await expect(service.setDefiningAttributes(idA, { attributeIds: [idC] })).rejects.toMatchObject({
      response: { code: 'PRODUCT_PRIMARY_CATEGORY_INVALID' },
    });
  });

  it('setDefiningAttributes blocked when product not DRAFT', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.PUBLISHED }) },
    };
    const service = harness(prisma);

    await expect(service.setDefiningAttributes(idA, { attributeIds: [] })).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('setDefiningAttributes stores defining attributes', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.DRAFT }) },
      categoryAttribute: { findMany: vi.fn().mockResolvedValue([{ attributeId: idC }]) },
      productVariantDefiningAttribute: {
        deleteMany: vi.fn().mockResolvedValue({}),
        createMany: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn(async (cb: any) => cb({
        productVariantDefiningAttribute: {
          deleteMany: vi.fn().mockResolvedValue({}),
          createMany: vi.fn().mockResolvedValue({}),
        },
      })),
    };
    const service = harness(prisma);

    const result = await service.setDefiningAttributes(idA, { attributeIds: [idC] });
    expect(result).toEqual([idC]);
  });

  it('create variant requires value for each defining attribute', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.DRAFT }) },
      productVariantDefiningAttribute: { findMany: vi.fn().mockResolvedValue([{ attributeId: idC }]) },
    };
    const service = harness(prisma);

    await expect(service.create(idA, { values: [] })).rejects.toMatchObject({
      response: { code: 'PRODUCT_PUBLICATION_INVALID' },
    });
  });

  it('create default variant when no defining attributes', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.DRAFT }) },
      productVariantDefiningAttribute: { findMany: vi.fn().mockResolvedValue([]) },
      productVariant: {
        findUnique: vi.fn().mockResolvedValue(null),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({
          id: idC,
          productId: idA,
          isDefault: true,
          status: 'ACTIVE',
          identityKey: '__default__',
          createdAt: new Date(),
          updatedAt: new Date(),
          values: [],
        }),
      },
    };
    const service = harness(prisma);

    const result = await service.create(idA, { values: [], isDefault: true });
    expect(result.isDefault).toBe(true);
  });

  it('create variant blocked when product not DRAFT', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: idA, primaryCategoryId: idB, status: ProductStatus.PUBLISHED }) },
    };
    const service = harness(prisma);

    await expect(service.create(idA, { values: [] })).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('findOne returns 404 for missing variant', async () => {
    const prisma = {
      productVariant: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.findOne(idA, idC)).rejects.toMatchObject({
      response: { code: 'PRODUCT_NOT_FOUND' },
    });
  });
});