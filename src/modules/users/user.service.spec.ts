import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PlatformAuthorizationService } from '../../common/auth/platform-authorization.service.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { UserService } from './user.service.js';

type MockFn = ReturnType<typeof vi.fn>;

describe('UserService', () => {
  const profile = {
    id: 'user-id',
    email: 'buyer@example.test',
    firstName: 'Alice',
    lastName: 'Nakamura',
    phone: null,
    avatarUrl: null,
    status: 'ACTIVE' as const,
    emailVerifiedAt: null,
    createdAt: new Date('2026-11-26T20:00:00.000Z'),
    permissions: [] as string[],
    platformRoles: [] as string[],
  };

  function buildService(options: { foundUser?: unknown; updatedUser?: unknown; permissions?: string[] } = {}): {
    service: UserService;
    findUnique: MockFn;
    update: MockFn;
    listPermissions: MockFn;
  } {
    const findUnique = vi
      .fn()
      .mockResolvedValue(options.foundUser === undefined ? profile : options.foundUser);
    const update = vi
      .fn()
      .mockResolvedValue(options.updatedUser === undefined ? profile : options.updatedUser);
    const listPermissions = vi.fn().mockResolvedValue(options.permissions ?? []);
    const listRoleKeys = vi.fn().mockResolvedValue([]);
    const prisma = { user: { findUnique, update } } as unknown as PrismaService;
    const platformAuthorization = { listPermissions, listRoleKeys } as unknown as PlatformAuthorizationService;

    return { service: new UserService(prisma, platformAuthorization), findUnique, update, listPermissions };
  }

  it('returns only the documented profile fields', async () => {
    const { service, findUnique, listPermissions } = buildService();

    await expect(service.getProfile('user-id')).resolves.toEqual(profile);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatarUrl: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });
    expect(listPermissions).toHaveBeenCalledWith('user-id');
  });

  it('allows only the four editable fields through to the database', async () => {
    const { service, update, listPermissions } = buildService({
      updatedUser: { ...profile, firstName: 'Alicia' },
    });
    const dto: UpdateUserDto = {
      firstName: 'Alicia',
      lastName: undefined,
      phone: null,
      avatarUrl: undefined,
    };

    await expect(service.updateProfile('user-id', dto)).resolves.toMatchObject({
      firstName: 'Alicia',
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: { firstName: 'Alicia', phone: null },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatarUrl: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });
    expect(listPermissions).toHaveBeenCalledWith('user-id');
  });

  it('never forwards protected fields even if they reach the service', async () => {
    const { service, update } = buildService();
    const dto = {
      email: 'attacker@example.test',
      status: 'SUSPENDED',
      passwordHash: 'raw-hash',
    } as unknown as UpdateUserDto;

    await expect(service.updateProfile('user-id', dto)).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects an empty patch', async () => {
    const { service, update } = buildService();

    await expect(service.updateProfile('user-id', {})).rejects.toMatchObject({
      status: 400,
      response: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    });
    expect(update).not.toHaveBeenCalled();
  });
});
