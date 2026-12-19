import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ProductService } from './product.service.js';

const productId = '44444444-4444-4444-8444-444444444444';
const categoryId = '55555555-5555-4555-8555-555555555555';
const variantId = '33333333-3333-4333-8333-333333333333';
const listingId = '11111111-1111-4111-8111-111111111111';
const vendorId = '22222222-2222-4222-8222-222222222222';

interface TestListingRow {
  id: string;
  vendorId: string;
  variantId: string;
  price: string;
  currency: string;
  vendor: { name: string; slug: string };
  inventory: { quantity: number; reserved: number } | null;
}

interface TestProductRow {
  id: string;
  name: string;
  primaryCategoryId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  additionalCategories: { categoryId: string }[];
  variants: { id: string; isDefault: boolean; listings: TestListingRow[] }[];
}

function publishedRow(overrides: Partial<TestProductRow> = {}): TestProductRow {
  return {
    id: productId,
    name: 'Portland cement 50kg',
    primaryCategoryId: categoryId,
    status: 'PUBLISHED',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    additionalCategories: [],
    variants: [
      {
        id: variantId,
        isDefault: true,
        listings: [
          {
            id: listingId,
            vendorId,
            variantId,
            price: '12.5',
            currency: 'USD',
            vendor: { name: 'Nile Cement Co.', slug: 'nile-cement' },
            inventory: { quantity: 40, reserved: 10 },
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('ProductService public marketplace', () => {
  it('exposes only published products with active offers from active vendors', async () => {
    const findMany = vi.fn().mockResolvedValue([publishedRow()]);
    const service = new ProductService({ product: { findMany } } as unknown as PrismaService);

    const result = await service.findPublished();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'PUBLISHED' },
        include: expect.objectContaining({
          variants: expect.objectContaining({
            where: { status: 'ACTIVE' },
            include: expect.objectContaining({
              listings: expect.objectContaining({
                where: { status: 'ACTIVE', vendor: { status: 'ACTIVE' } },
              }),
            }),
          }),
        }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0].offers).toEqual([
      {
        id: listingId,
        vendorId,
        vendorName: 'Nile Cement Co.',
        vendorSlug: 'nile-cement',
        variantId,
        price: 12.5,
        currency: 'USD',
        inStock: true,
        availableQuantity: 30,
      },
    ]);
    expect(result[0].variants).toEqual([{ id: variantId, isDefault: true }]);
  });

  it('marks an offer out of stock when reserved stock covers quantity', async () => {
    const row = publishedRow();
    row.variants[0].listings[0].inventory = { quantity: 5, reserved: 5 };
    const service = new ProductService({
      product: { findMany: vi.fn().mockResolvedValue([row]) },
    } as unknown as PrismaService);

    const result = await service.findPublished();

    expect(result[0].offers[0]).toMatchObject({ inStock: false, availableQuantity: 0 });
  });

  it('hides draft or unknown products from the public detail endpoint', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new ProductService({ product: { findFirst } } as unknown as PrismaService);

    await expect(service.findPublishedOne(productId)).rejects.toMatchObject({
      response: { code: 'PRODUCT_NOT_FOUND' },
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: productId, status: 'PUBLISHED' } }),
    );
  });
});
