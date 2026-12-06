import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AttributeService } from './attribute.service.js';
import { AttributeMode, AttributeDataType } from '../../generated/prisma/enums.js';

const idA = '11111111-1111-4111-8111-111111111111';
const idB = '22222222-2222-4222-8222-222222222222';

function p2002(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.1',
  });
}

describe('AttributeService', () => {
  it('creates an attribute', async () => {
    const prisma = {
      attribute: {
        create: vi.fn().mockResolvedValue({
          id: idA,
          name: 'Color',
          mode: AttributeMode.PREDEFINED_ONLY,
          dataType: AttributeDataType.TEXT,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          options: [],
        }),
      },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    const result = await service.create({
      name: 'Color',
      mode: AttributeMode.PREDEFINED_ONLY,
      dataType: AttributeDataType.TEXT,
    });

    expect(result.id).toBe(idA);
    expect(result.name).toBe('Color');
    expect(result.options).toEqual([]);
  });

  it('maps P2002 to ATTRIBUTE_NAME_CONFLICT on create', async () => {
    const prisma = {
      attribute: {
        create: vi.fn().mockRejectedValue(p2002()),
      },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(
      service.create({
        name: 'Color',
        mode: AttributeMode.PREDEFINED_ONLY,
        dataType: AttributeDataType.TEXT,
      }),
    ).rejects.toMatchObject({ response: { code: 'ATTRIBUTE_NAME_CONFLICT' } });
  });

  it('findOne returns 404 for missing', async () => {
    const prisma = {
      attribute: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.findOne(idA)).rejects.toMatchObject({ response: { code: 'ATTRIBUTE_NOT_FOUND' } });
  });

  it('findAll returns list', async () => {
    const prisma = {
      attribute: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: idA,
            name: 'Color',
            mode: AttributeMode.PREDEFINED_ONLY,
            dataType: AttributeDataType.TEXT,
            createdAt: new Date(),
            updatedAt: new Date(),
            options: [],
          },
        ]),
      },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    const result = await service.findAll();
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('Color');
  });

  it('update maps P2025 to 404', async () => {
    const err = new Prisma.PrismaClientKnownRequestError('not found', {
      code: 'P2025',
      clientVersion: '7.10.1',
    });
    const prisma = {
      attribute: { update: vi.fn().mockRejectedValue(err) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.update(idA, { name: 'Size' })).rejects.toMatchObject({
      response: { code: 'ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('addOption throws 404 when attribute missing', async () => {
    const prisma = {
      attribute: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.addOption(idA, { label: 'Red' })).rejects.toMatchObject({
      response: { code: 'ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('assignToCategory throws 404 when category missing', async () => {
    const prisma = {
      category: { findUnique: vi.fn().mockResolvedValue(null) },
      attribute: { findUnique: vi.fn().mockResolvedValue({ id: idA }) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.assignToCategory(idB, idA, {})).rejects.toMatchObject({
      response: { code: 'CATEGORY_NOT_FOUND' },
    });
  });

  it('assignToCategory throws 404 when attribute missing', async () => {
    const prisma = {
      category: { findUnique: vi.fn().mockResolvedValue({ id: idB }) },
      attribute: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.assignToCategory(idB, idA, {})).rejects.toMatchObject({
      response: { code: 'ATTRIBUTE_NOT_FOUND' },
    });
  });

  it('unassignFromCategory maps P2025 to 404', async () => {
    const err = new Prisma.PrismaClientKnownRequestError('not found', {
      code: 'P2025',
      clientVersion: '7.10.1',
    });
    const prisma = {
      categoryAttribute: { delete: vi.fn().mockRejectedValue(err) },
    } as unknown as PrismaService;
    const service = new AttributeService(prisma);

    await expect(service.unassignFromCategory(idB, idA)).rejects.toMatchObject({
      response: { code: 'CATEGORY_ATTRIBUTE_NOT_FOUND' },
    });
  });
});