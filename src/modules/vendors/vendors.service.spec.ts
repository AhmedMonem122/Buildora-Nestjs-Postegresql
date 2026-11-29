import { Prisma, type UserStatus } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { VENDOR_RESPONSE_FIELDS } from './vendor-response.mapper.js';
import { VendorsService } from './vendors.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const vendorId = '22222222-2222-4222-8222-222222222222';
const roleId = '33333333-3333-4333-8333-333333333333';
const memberId = '44444444-4444-4444-8444-444444444444';
const createdAt = new Date('2026-11-29T20:00:00.000Z');

const vendorRecord = {
  id: vendorId,
  name: 'Example Market',
  slug: 'example-market',
  status: 'PENDING' as const,
  email: 'contact@example.test',
  phone: '+12025550123',
  description: 'Description',
  createdAt,
};

interface TxMock {
  $queryRaw: ReturnType<typeof vi.fn>;
  user: { update: ReturnType<typeof vi.fn> };
  vendor: { create: ReturnType<typeof vi.fn> };
  vendorRole: { create: ReturnType<typeof vi.fn> };
  vendorMember: { create: ReturnType<typeof vi.fn> };
  vendorMemberRole: { create: ReturnType<typeof vi.fn> };
}

interface HarnessOptions {
  status?: UserStatus;
  emailVerifiedAt?: Date | null;
  creatorMissing?: boolean;
  vendorCreateOutcomes?: unknown[];
  failureStage?: 'role' | 'member' | 'assignment';
}

interface Harness {
  service: VendorsService;
  transaction: ReturnType<typeof vi.fn>;
  transactions: TxMock[];
}

function p2002(meta?: Record<string, unknown>): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.1',
    meta,
  });
}

function slugConflict(index: string): Prisma.PrismaClientKnownRequestError {
  return p2002({
    driverAdapterError: { cause: { constraint: { index } } },
    modelName: 'Vendor',
  });
}

function isFailureOutcome(value: unknown): boolean {
  return (
    value instanceof Error ||
    (typeof value === 'object' && value !== null && 'code' in value && 'clientVersion' in value)
  );
}

function createTx(index: number, options: HarnessOptions): TxMock {
  const vendorCreate = vi.fn();
  const outcome = options.vendorCreateOutcomes?.[index];

  if (isFailureOutcome(outcome)) {
    vendorCreate.mockRejectedValue(outcome);
  } else {
    vendorCreate.mockImplementation((args: { data: { slug: string } }) =>
      Promise.resolve(outcome ?? { ...vendorRecord, slug: args.data.slug }),
    );
  }

  const vendorRoleCreate = vi.fn().mockResolvedValue({ id: roleId });
  const vendorMemberCreate = vi.fn().mockResolvedValue({ id: memberId });
  const vendorMemberRoleCreate = vi.fn().mockResolvedValue({});

  if (options.failureStage === 'role') {
    vendorRoleCreate.mockRejectedValue(new Error('role write failed'));
  }

  if (options.failureStage === 'member') {
    vendorMemberCreate.mockRejectedValue(new Error('member write failed'));
  }

  if (options.failureStage === 'assignment') {
    vendorMemberRoleCreate.mockRejectedValue(new Error('assignment write failed'));
  }

  return {
    $queryRaw: vi.fn().mockResolvedValue(
      options.creatorMissing === true
        ? []
        : [
            {
              id: userId,
              status: options.status ?? 'ACTIVE',
              emailVerifiedAt:
                options.emailVerifiedAt === undefined ? new Date() : options.emailVerifiedAt,
            },
          ],
    ),
    user: { update: vi.fn() },
    vendor: { create: vendorCreate },
    vendorRole: { create: vendorRoleCreate },
    vendorMember: { create: vendorMemberCreate },
    vendorMemberRole: { create: vendorMemberRoleCreate },
  };
}

function createHarness(options: HarnessOptions = {}): Harness {
  const transactions: TxMock[] = [];
  let attempt = 0;

  const transaction = vi.fn(
    async (callback: (tx: TxMock) => Promise<unknown>): Promise<unknown> => {
      attempt += 1;
      const tx = createTx(attempt - 1, options);
      transactions.push(tx);
      return callback(tx);
    },
  );

  const prisma = { $transaction: transaction } as unknown as PrismaService;

  return { service: new VendorsService(prisma), transaction, transactions };
}

const fullDto = {
  name: 'Example Market',
  description: 'Description',
  contactEmail: 'contact@example.test',
  phone: '+12025550123',
};

describe('VendorsService', () => {
  it('creates the vendor, owner role, ACTIVE membership, and assignment in one transaction', async () => {
    const harness = createHarness();

    const result = await harness.service.create(userId, fullDto);

    expect(result).toEqual({
      id: vendorId,
      name: 'Example Market',
      slug: 'example-market',
      status: 'PENDING',
      contactEmail: 'contact@example.test',
      phone: '+12025550123',
      description: 'Description',
      createdAt,
    });
    expect(harness.transaction).toHaveBeenCalledTimes(1);

    const tx = harness.transactions[0];
    const sql = tx.$queryRaw.mock.calls[0][0].join('');

    expect(sql).toContain('FOR KEY SHARE');
    expect(tx.$queryRaw.mock.calls[0][1]).toBe(userId);
    expect(tx.vendor.create).toHaveBeenCalledWith({
      data: {
        name: 'Example Market',
        slug: 'example-market',
        description: 'Description',
        email: 'contact@example.test',
        phone: '+12025550123',
        status: 'PENDING',
        verifiedAt: null,
        suspendedAt: null,
      },
      select: VENDOR_RESPONSE_FIELDS,
    });
    expect(tx.vendorRole.create).toHaveBeenCalledWith({
      data: {
        vendorId,
        key: 'OWNER',
        name: 'Owner',
        description: null,
        isSystem: true,
        isOwner: true,
      },
    });
    expect(tx.vendorMember.create).toHaveBeenCalledWith({
      data: {
        vendorId,
        userId,
        status: 'ACTIVE',
        joinedAt: expect.any(Date),
        invitedByUserId: null,
      },
    });
    expect(tx.vendorMemberRole.create).toHaveBeenCalledWith({
      data: {
        vendorId,
        vendorMemberId: memberId,
        vendorRoleId: roleId,
        assignedByUserId: userId,
      },
    });
    expect(tx).not.toHaveProperty('vendorRolePermission');
    expect(tx).not.toHaveProperty('platformRole');
  });

  it('stores omitted optional fields as null', async () => {
    const harness = createHarness();

    await harness.service.create(userId, { name: 'Example Market' });

    expect(harness.transactions[0].vendor.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ description: null, email: null, phone: null }),
      }),
    );
  });

  it('rejects a suspended creator without writing anything', async () => {
    const harness = createHarness({ status: 'SUSPENDED' });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toMatchObject({
      response: { code: 'ACCOUNT_SUSPENDED' },
    });
    expect(harness.transactions[0].vendor.create).not.toHaveBeenCalled();
  });

  it('rejects an inactive creator with USER_STATE_INVALID and never reactivates it', async () => {
    const harness = createHarness({ status: 'INACTIVE' });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toMatchObject({
      response: { code: 'USER_STATE_INVALID' },
    });
    expect(harness.transactions[0].vendor.create).not.toHaveBeenCalled();
    expect(harness.transactions[0].user.update).not.toHaveBeenCalled();
  });

  it('rejects an unverified creator without writing anything', async () => {
    const harness = createHarness({ emailVerifiedAt: null });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toMatchObject({
      response: { code: 'EMAIL_NOT_VERIFIED' },
    });
    expect(harness.transactions[0].vendor.create).not.toHaveBeenCalled();
  });

  it('rejects a missing creator row as USER_STATE_INVALID', async () => {
    const harness = createHarness({ creatorMissing: true });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toMatchObject({
      response: { code: 'USER_STATE_INVALID' },
    });
  });

  it('retries an exact slug collision in a completely fresh transaction', async () => {
    const harness = createHarness({
      vendorCreateOutcomes: [slugConflict('vendors_slug_key'), undefined],
    });

    const result = await harness.service.create(userId, { name: 'Example Market' });

    expect(result.slug).toBe('example-market-2');
    expect(harness.transaction).toHaveBeenCalledTimes(2);
    expect(harness.transactions[0].vendor.create).toHaveBeenCalledTimes(1);
    expect(harness.transactions[1].vendor.create).toHaveBeenCalledTimes(1);
    expect(harness.transactions[0].vendorRole.create).not.toHaveBeenCalled();
    expect(harness.transactions[0].$queryRaw).toHaveBeenCalledTimes(1);
    expect(harness.transactions[1].$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('does not allow concurrent requests to commit the same slug', async () => {
    const secondUserId = '55555555-5555-4555-8555-555555555555';
    const firstHarness = createHarness();
    const secondHarness = createHarness({
      vendorCreateOutcomes: [slugConflict('vendors_slug_key'), undefined],
    });

    const [first, second] = await Promise.all([
      firstHarness.service.create(userId, { name: 'Example Market' }),
      secondHarness.service.create(secondUserId, { name: 'Example Market' }),
    ]);

    expect(first.slug).toBe('example-market');
    expect(second.slug).toBe('example-market-2');
    expect(firstHarness.transaction).toHaveBeenCalledTimes(1);
    expect(secondHarness.transaction).toHaveBeenCalledTimes(2);
    expect(firstHarness.transactions[0].vendor.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: 'example-market' }),
      }),
    );
    expect(secondHarness.transactions[0].vendor.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: 'example-market' }),
      }),
    );
    expect(secondHarness.transactions[1].vendor.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ slug: 'example-market-2' }),
      }),
    );
    expect(secondHarness.transactions[1].vendorMember.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: secondUserId }),
      }),
    );
  });

  it('stops after five slug candidates', async () => {
    const conflict = slugConflict('vendors_slug_key');
    const harness = createHarness({
      vendorCreateOutcomes: [conflict, conflict, conflict, conflict, conflict],
    });

    await expect(harness.service.create(userId, { name: 'Example Market' })).rejects.toMatchObject({
      response: { code: 'CONFLICT' },
    });
    expect(harness.transaction).toHaveBeenCalledTimes(5);
  });

  it('does not retry when P2002 metadata is missing', async () => {
    const harness = createHarness({ vendorCreateOutcomes: [p2002()] });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toBeInstanceOf(
      Prisma.PrismaClientKnownRequestError,
    );
    expect(harness.transaction).toHaveBeenCalledTimes(1);
  });

  it('does not retry unrelated unique constraints', async () => {
    const harness = createHarness({
      vendorCreateOutcomes: [slugConflict('vendor_roles_one_owner_per_vendor')],
    });

    await expect(harness.service.create(userId, { name: 'Example' })).rejects.toMatchObject({
      code: 'P2002',
    });
    expect(harness.transaction).toHaveBeenCalledTimes(1);
  });

  it.each(['role', 'member', 'assignment'] as const)(
    'propagates a %s write failure without continuing later writes',
    async (stage) => {
      const harness = createHarness({ failureStage: stage });

      await expect(harness.service.create(userId, { name: 'Example' })).rejects.toThrow(
        `${stage} write failed`,
      );
      expect(harness.transaction).toHaveBeenCalledTimes(1);
      expect(harness.transactions[0].vendor.create).toHaveBeenCalledTimes(1);

      if (stage === 'role') {
        expect(harness.transactions[0].vendorMember.create).not.toHaveBeenCalled();
      }

      if (stage === 'member') {
        expect(harness.transactions[0].vendorMemberRole.create).not.toHaveBeenCalled();
      }

      if (stage === 'assignment') {
        expect(harness.transactions[0].vendorMemberRole.create).toHaveBeenCalledTimes(1);
      }
    },
  );
});
