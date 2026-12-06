import { Prisma } from '../../generated/prisma/client.js';
import { ProductStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ProductService } from './product.service.js';

const idA = '11111111-1111-4111-8111-111111111111';
const idB = '22222222-2222-4222-8222-222222222222';
const idC = '33333333-3333-4333-8333-333333333333';

function harness(prisma: any): ProductService {
  return new ProductService(prisma as PrismaService);
}

describe('ProductService', () => {
  it('creates a DRAFT product with primary and additional categories', async () => {
    const prisma = {
      category: {
        findUnique: vi.fn().mockResolvedValue({ id: idB }),
        findMany: vi.fn().mockResolvedValue([{ id: idC }]),
      },
      product: {
        create: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.DRAFT,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          additionalCategories: [{ categoryId: idC }],
        }),
      },
    };
    const service = harness(prisma);

    const result = await service.create({
      name: 'Cement',
      primaryCategoryId: idB,
      additionalCategoryIds: [idC],
    });

    expect(result.id).toBe(idA);
    expect(result.status).toBe(ProductStatus.DRAFT);
    expect(result.primaryCategoryId).toBe(idB);
    expect(result.additionalCategoryIds).toEqual([idC]);
  });

  it('rejects overlap between primary and additional categories', async () => {
    const prisma = {
      category: { findUnique: vi.fn(), findMany: vi.fn() },
      product: { create: vi.fn() },
    };
    const service = harness(prisma);

    await expect(
      service.create({
        name: 'Cement',
        primaryCategoryId: idB,
        additionalCategoryIds: [idB],
      }),
    ).rejects.toMatchObject({ response: { code: 'PRODUCT_CATEGORY_OVERLAP' } });
  });

  it('rejects missing primary category', async () => {
    const prisma = {
      category: {
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn(),
      },
      product: { create: vi.fn() },
    };
    const service = harness(prisma);

    await expect(
      service.create({ name: 'Cement', primaryCategoryId: idB }),
    ).rejects.toMatchObject({ response: { code: 'PRODUCT_PRIMARY_CATEGORY_INVALID' } });
  });

  it('rejects missing additional category', async () => {
    const prisma = {
      category: {
        findUnique: vi.fn().mockResolvedValue({ id: idB }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      product: { create: vi.fn() },
    };
    const service = harness(prisma);

    await expect(
      service.create({ name: 'Cement', primaryCategoryId: idB, additionalCategoryIds: [idC] }),
    ).rejects.toMatchObject({ response: { code: 'PRODUCT_ADDITIONAL_CATEGORY_INVALID' } });
  });

  it('findOne returns 404 for missing', async () => {
    const prisma = {
      product: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.findOne(idA)).rejects.toMatchObject({ response: { code: 'PRODUCT_NOT_FOUND' } });
  });

  it('update is blocked when not DRAFT', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.PUBLISHED,
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    await expect(service.update(idA, { name: 'New' })).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('publish transitions DRAFT to PUBLISHED when categories active', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.DRAFT,
          additionalCategories: [{ categoryId: idC }],
        }),
        update: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.PUBLISHED,
          createdAt: new Date(),
          updatedAt: new Date(),
          additionalCategories: [{ categoryId: idC }],
        }),
      },
      category: {
        findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }),
        findMany: vi.fn().mockResolvedValue([{ id: idC, status: 'ACTIVE' }]),
      },
      productVariant: {
        findMany: vi.fn().mockResolvedValue([{ status: 'ACTIVE', values: [] }]),
      },
      categoryAttribute: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const service = harness(prisma);

    const result = await service.publish(idA);
    expect(result.status).toBe(ProductStatus.PUBLISHED);
  });

  it('publish is blocked when primary category inactive', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.DRAFT,
          additionalCategories: [],
        }),
      },
      category: {
        findUnique: vi.fn().mockResolvedValue({ status: 'INACTIVE' }),
        findMany: vi.fn(),
      },
    };
    const service = harness(prisma);

    await expect(service.publish(idA)).rejects.toMatchObject({
      response: { code: 'PRODUCT_PUBLICATION_INVALID' },
    });
  });

  it('publish is blocked when not DRAFT', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.PUBLISHED,
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    await expect(service.publish(idA)).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('archive and restore cycle', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.PUBLISHED,
          additionalCategories: [],
        }),
        update: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.ARCHIVED,
          createdAt: new Date(),
          updatedAt: new Date(),
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    const archived = await service.archive(idA);
    expect(archived.status).toBe(ProductStatus.ARCHIVED);
  });

  it('restore is blocked when not ARCHIVED', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.DRAFT,
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    await expect(service.restore(idA)).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('addAdditionalCategory rejects overlap with primary', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.DRAFT,
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    await expect(service.addAdditionalCategory(idA, idB)).rejects.toMatchObject({
      response: { code: 'PRODUCT_CATEGORY_OVERLAP' },
    });
  });

  it('addAdditionalCategory rejects when not DRAFT', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Cement',
          primaryCategoryId: idB,
          status: ProductStatus.PUBLISHED,
          additionalCategories: [],
        }),
      },
    };
    const service = harness(prisma);

    await expect(service.addAdditionalCategory(idA, idC)).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });

  it('removeAdditionalCategory is blocked when not DRAFT', async () => {
    const prisma = {
      product: {
        findUnique: vi.fn().mockResolvedValue({ id: idA, status: ProductStatus.PUBLISHED }),
      },
    };
    const service = harness(prisma);

    await expect(service.removeAdditionalCategory(idA, idC)).rejects.toMatchObject({
      response: { code: 'PRODUCT_STATE_INVALID' },
    });
  });
});