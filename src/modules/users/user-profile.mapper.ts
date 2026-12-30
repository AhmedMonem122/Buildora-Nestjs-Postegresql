import type { User } from '../../generated/prisma/client.js';
import type { UserProfileDto } from './dto/user-profile.dto.js';

type UserProfileSource = Pick<
  User,
  | 'id'
  | 'email'
  | 'firstName'
  | 'lastName'
  | 'phone'
  | 'avatarUrl'
  | 'status'
  | 'emailVerifiedAt'
  | 'createdAt'
> & {
  permissions: string[];
  platformRoles: string[];
};

export function toUserProfile(user: UserProfileSource): UserProfileDto {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
    permissions: user.permissions,
    platformRoles: user.platformRoles,
  };
}
