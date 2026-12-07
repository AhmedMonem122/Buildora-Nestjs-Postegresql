import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { CatalogService } from './catalog.service.js';

function makePrisma(rows: unknown[]): PrismaService {
  return {
    category: {
      findMany: vi.fn().mockResolvedValue(rows),
    },
  } as unknown as PrismaService;
}

function row(
  id: string,
  name: string,
  parentId: string | null,
  status: 'ACTIVE' | 'INACTIVE',
): { id: string; name: string; parentId: string | null; status: 'ACTIVE' | 'INACTIVE' } {
  return { id, name, parentId, status };
}

describe('CatalogService.findPublicCategories', () => {
  it('returns an active root with active descendants', async () => {
    const prisma = makePrisma([
      row('root', 'Root', null, 'ACTIVE'),
      row('child', 'Child', 'root', 'ACTIVE'),
      row('grandchild', 'Grandchild', 'child', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('root');
    expect(result[0].children).toHaveLength(1);
    expect(result[0].children[0].id).toBe('child');
    expect(result[0].children[0].children).toHaveLength(1);
    expect(result[0].children[0].children[0].id).toBe('grandchild');
  });

  it('excludes inactive root categories', async () => {
    const prisma = makePrisma([row('root', 'Root', null, 'INACTIVE')]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toEqual([]);
  });

  it('excludes active descendants beneath an inactive ancestor', async () => {
    const prisma = makePrisma([
      row('root', 'Root', null, 'INACTIVE'),
      row('child', 'Child', 'root', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toEqual([]);
  });

  it('excludes inactive descendants without excluding unrelated active branches', async () => {
    const prisma = makePrisma([
      row('root', 'Root', null, 'ACTIVE'),
      row('active-child', 'Active Child', 'root', 'ACTIVE'),
      row('inactive-child', 'Inactive Child', 'root', 'INACTIVE'),
      row('hidden-grandchild', 'Hidden Grandchild', 'inactive-child', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toHaveLength(1);
    expect(result[0].children.map((node) => node.id)).toEqual(['active-child']);
  });

  it('checks multiple levels of ancestors', async () => {
    const prisma = makePrisma([
      row('root', 'Root', null, 'ACTIVE'),
      row('middle', 'Middle', 'root', 'INACTIVE'),
      row('leaf', 'Leaf', 'middle', 'ACTIVE'),
      row('sibling', 'Sibling', 'root', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toHaveLength(1);
    expect(result[0].children.map((node) => node.id)).toEqual(['sibling']);
  });

  it('orders roots and siblings by name then id', async () => {
    const prisma = makePrisma([
      row('z', 'Zebra', null, 'ACTIVE'),
      row('a2', 'Apple', null, 'ACTIVE'),
      row('a1', 'Apple', null, 'ACTIVE'),
      row('parent', 'Parent', null, 'ACTIVE'),
      row('c2', 'Child B', 'parent', 'ACTIVE'),
      row('c1', 'Child A', 'parent', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result.map((node) => node.id)).toEqual(['a1', 'a2', 'parent', 'z']);
    expect(result[2].children.map((node) => node.id)).toEqual(['c1', 'c2']);
  });

  it('returns exactly the four public fields', async () => {
    const prisma = makePrisma([
      row('root', 'Root', null, 'ACTIVE'),
      row('child', 'Child', 'root', 'ACTIVE'),
    ]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(Object.keys(result[0])).toEqual(['id', 'name', 'parentId', 'children']);
    expect(Object.keys(result[0].children[0])).toEqual(['id', 'name', 'parentId', 'children']);
    expect(result[0].parentId).toBeNull();
    expect(result[0].children[0].parentId).toBe('root');
  });

  it('gives leaf nodes an empty children array', async () => {
    const prisma = makePrisma([row('leaf', 'Leaf', null, 'ACTIVE')]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result[0].children).toEqual([]);
  });

  it('returns an empty array for an empty catalog', async () => {
    const prisma = makePrisma([]);
    const service = new CatalogService(prisma);

    const result = await service.findPublicCategories();

    expect(result).toEqual([]);
  });

  it('queries the database once', async () => {
    const prisma = makePrisma([row('root', 'Root', null, 'ACTIVE')]);
    const service = new CatalogService(prisma);

    await service.findPublicCategories();

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(prisma.category.findMany).toHaveBeenCalledTimes(1);
  });
});
