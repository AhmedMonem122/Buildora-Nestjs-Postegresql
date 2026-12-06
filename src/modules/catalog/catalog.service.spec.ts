import { Prisma } from '../../generated/prisma/client.js';
import { CategoryStatus } from '../../generated/prisma/enums.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CatalogService } from './catalog.service.js';

const idA = '11111111-1111-4111-8111-111111111111';
const idB = '22222222-2222-4222-8222-222222222222';

interface TxMock {
  $queryRaw: ReturnType<typeof vi.fn>;
  category: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
}

function createTx(overrides: Partial<TxMock> = {}): TxMock {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    category: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
    },
    ...overrides,
  };
}

function harness(tx: TxMock): { service: CatalogService; transaction: ReturnType<typeof vi.fn> } {
  const transaction = vi.fn(async (cb: (t: TxMock) => Promise<unknown>) => cb(tx));
  const prisma = { $transaction: transaction, category: tx.category } as unknown as PrismaService;
  return { service: new CatalogService(prisma), transaction };
}

function p2002(index: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.1',
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  });
}

describe('CatalogService', () => {
  it('creates root category', async () => {
    const tx = createTx();
    tx.category.create.mockResolvedValue({
      id: idA,
      name: 'Root',
      parentId: null,
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const { service } = harness(tx);

    const result = await service.create({ name: 'Root' });

    expect(result.id).toBe(idA);
    expect(result.parentId).toBeNull();
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it('rejects missing parent on create', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue(null);
    const { service } = harness(tx);

    await expect(service.create({ name: 'Child', parentId: idB })).rejects.toMatchObject({
      response: { code: 'CATEGORY_PARENT_NOT_FOUND' },
    });
  });

  it('rejects inactive parent on create', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue({ id: idB, status: 'INACTIVE' });
    const { service } = harness(tx);

    await expect(service.create({ name: 'Child', parentId: idB })).rejects.toMatchObject({
      response: { code: 'CATEGORY_PARENT_INACTIVE' },
    });
  });

  it('maps P2002 to CATEGORY_NAME_CONFLICT on create', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue({ id: idB, status: 'ACTIVE' });
    tx.category.create.mockRejectedValue(p2002('categories_sibling_name_ci'));
    const { service } = harness(tx);

    await expect(service.create({ name: 'Dup', parentId: idB })).rejects.toMatchObject({
      response: { code: 'CATEGORY_NAME_CONFLICT' },
    });
  });

  it('findOne returns 404 for missing', async () => {
    const prisma = {
      $transaction: vi.fn(),
      category: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    await expect(service.findOne(idA)).rejects.toMatchObject({
      response: { code: 'CATEGORY_NOT_FOUND' },
    });
  });

  it('findAll flat orders by name then id (mocked)', async () => {
    const prisma = {
      $transaction: vi.fn(),
      category: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: idB,
            name: 'B',
            parentId: null,
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: idA,
            name: 'A',
            parentId: null,
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    const result = await service.findAll('flat');
    expect((result as { name: string }[]).map((r) => r.name)).toEqual(['A', 'B']);
  });

  it('findAll tree builds children', async () => {
    const prisma = {
      $transaction: vi.fn(),
      category: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: idA,
            name: 'Parent',
            parentId: null,
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          {
            id: idB,
            name: 'Child',
            parentId: idA,
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ]),
      },
    } as unknown as PrismaService;
    const service = new CatalogService(prisma);

    const result = (await service.findAll('tree')) as {
      name: string;
      children: { name: string }[];
    }[];
    expect(result[0].name).toBe('Parent');
    expect(result[0].children[0].name).toBe('Child');
  });

  it('rename preserves parent/status and updates name', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue({ id: idA, parentId: null, status: 'INACTIVE' });
    tx.category.update.mockResolvedValue({
      id: idA,
      name: 'Renamed',
      parentId: null,
      status: 'INACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { service } = harness(tx);

    const result = await service.rename(idA, { name: 'Renamed' });
    expect(result.name).toBe('Renamed');
    expect(result.status).toBe('INACTIVE');
  });

  it('updateStatus changes status only', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue({ id: idA });
    tx.category.update.mockResolvedValue({
      id: idA,
      name: 'X',
      parentId: null,
      status: 'INACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { service } = harness(tx);

    const result = await service.updateStatus(idA, { status: CategoryStatus.INACTIVE });
    expect(result.status).toBe('INACTIVE');
  });

  it('reparent to root preserves status', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValueOnce({ id: idA, parentId: idB, status: 'ACTIVE' }); // target
    // proposed parent null -> no parent lookup
    tx.category.findMany.mockResolvedValue([{ id: idA, parentId: idB }]);
    tx.category.update.mockResolvedValue({
      id: idA,
      name: 'X',
      parentId: null,
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const { service } = harness(tx);

    const result = await service.reparent(idA, { parentId: null });
    expect(result.parentId).toBeNull();
    expect(result.status).toBe('ACTIVE');
  });

  it('reparent rejects self parent', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue({ id: idA, parentId: null, status: 'ACTIVE' });
    const { service } = harness(tx);

    await expect(service.reparent(idA, { parentId: idA })).rejects.toMatchObject({
      response: { code: 'CATEGORY_SELF_PARENT' },
    });
  });

  it('reparent rejects descendant cycle', async () => {
    const tx = createTx();
    tx.category.findUnique
      .mockResolvedValueOnce({ id: idA, parentId: null, status: 'ACTIVE' }) // target
      .mockResolvedValueOnce({ id: idB, status: 'ACTIVE' }); // parent
    tx.category.findMany.mockResolvedValue([
      { id: idA, parentId: null },
      { id: idB, parentId: idA },
    ]);
    const { service } = harness(tx);

    // moving A under B (descendant) should cycle
    await expect(service.reparent(idA, { parentId: idB })).rejects.toMatchObject({
      response: { code: 'CATEGORY_CYCLE_DETECTED' },
    });
  });

  it('reparent rejects inactive proposed parent', async () => {
    const tx = createTx();
    tx.category.findUnique
      .mockResolvedValueOnce({ id: idA, parentId: null, status: 'ACTIVE' })
      .mockResolvedValueOnce({ id: idB, status: 'INACTIVE' });
    const { service } = harness(tx);

    await expect(service.reparent(idA, { parentId: idB })).rejects.toMatchObject({
      response: { code: 'CATEGORY_PARENT_INACTIVE' },
    });
  });

  it('reparent rejects missing target', async () => {
    const tx = createTx();
    tx.category.findUnique.mockResolvedValue(null);
    const { service } = harness(tx);

    await expect(service.reparent(idA, { parentId: null })).rejects.toMatchObject({
      response: { code: 'CATEGORY_NOT_FOUND' },
    });
  });
});
