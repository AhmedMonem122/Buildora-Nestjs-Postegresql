import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PlatformAuthorizationService } from '../../common/auth/platform-authorization.service.js';
import type { StorageService } from '../storage/storage.service.js';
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
    remove: MockFn;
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
    const remove = vi.fn().mockResolvedValue(undefined);
    const storage = { remove } as unknown as StorageService;

    return { service: new UserService(prisma, platformAuthorization, storage), findUnique, update, listPermissions, remove };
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

  it('deletes the previous uploaded avatar after the new one is saved', async () => {
    const oldAvatar = 'users/user-id/01900000-0000-7000-8000-000000000001-old.png';
    const newAvatar = 'users/user-id/01900000-0000-7000-8000-000000000002-new.png';
    const { service, update, remove } = buildService({
      foundUser: { ...profile, avatarUrl: oldAvatar },
      updatedUser: { ...profile, avatarUrl: newAvatar },
    });

    await service.updateProfile('user-id', { avatarUrl: newAvatar });

    expect(update).toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('user-id', oldAvatar);
  });

  it('does not delete anything when the avatar is unchanged', async () => {
    const avatar = 'users/user-id/01900000-0000-7000-8000-000000000002-new.png';
    const { service, remove } = buildService({
      foundUser: { ...profile, avatarUrl: avatar },
      updatedUser: { ...profile, avatarUrl: avatar },
    });

    await service.updateProfile('user-id', { avatarUrl: avatar });

    expect(remove).not.toHaveBeenCalled();
  });

  it('rejects a storage path that belongs to another user', async () => {
    const { service, update, remove } = buildService();

    await expect(
      service.updateProfile('user-id', {
        avatarUrl: 'users/other-user/01900000-0000-7000-8000-000000000002-avatar.png',
      }),
    ).rejects.toMatchObject({ status: 400, response: expect.objectContaining({ code: 'BAD_REQUEST' }) });
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
});
