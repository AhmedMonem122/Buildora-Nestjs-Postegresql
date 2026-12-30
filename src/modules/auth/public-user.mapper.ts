import type { User } from '../../generated/prisma/client.js';
import type { PublicUserDto } from './dto/public-user.dto.js';

type PublicUserSource = Pick<
  User,
  'id' | 'email' | 'firstName' | 'lastName' | 'status' | 'emailVerifiedAt' | 'createdAt'
> & {
  permissions: string[];
  platformRoles: string[];
};

export function toPublicUser(user: PublicUserSource): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
    permissions: user.permissions,
    platformRoles: user.platformRoles,
  };
}
