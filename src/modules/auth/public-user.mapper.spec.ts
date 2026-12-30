import { toPublicUser } from './public-user.mapper.js';

describe('toPublicUser', () => {
  it('maps only approved public fields', () => {
    const createdAt = new Date('2026-11-26T20:00:00.000Z');
    const user = {
      id: 'user-id',
      email: 'buyer@example.com',
      firstName: 'Alice',
      lastName: 'Nakamura',
      status: 'ACTIVE' as const,
      emailVerifiedAt: null,
      createdAt,
      permissions: [],
      platformRoles: [],
    };

    expect(toPublicUser(user)).toEqual({
      id: 'user-id',
      email: 'buyer@example.com',
      firstName: 'Alice',
      lastName: 'Nakamura',
      status: 'ACTIVE',
      emailVerifiedAt: null,
      createdAt,
      permissions: [],
      platformRoles: [],
    });
  });

  it('cannot expose passwordHash because it is absent from the source type', () => {
    const keys = new Set(
      Object.keys(
        toPublicUser({
          id: 'user-id',
          email: 'buyer@example.com',
          firstName: 'Alice',
          lastName: 'Nakamura',
          status: 'ACTIVE',
          emailVerifiedAt: null,
          createdAt: new Date(),
          permissions: [],
          platformRoles: [],
        }),
      ),
    );

    expect(keys.has('passwordHash')).toBe(false);
    expect(keys.has('platformRoles')).toBe(true);
  });
});
