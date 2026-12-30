import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { Prisma, type UserStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PlatformAuthorizationService } from '../../common/auth/platform-authorization.service.js';
import { isUserStoragePath, StorageService } from '../storage/storage.service.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { UserProfileDto } from './dto/user-profile.dto.js';
import { toUserProfile } from './user-profile.mapper.js';

const EDITABLE_FIELDS = ['firstName', 'lastName', 'phone', 'avatarUrl'] as const;

const PROFILE_FIELDS = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  avatarUrl: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} as const;

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly platformAuthorization: PlatformAuthorizationService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  async getProfile(userId: string): Promise<UserProfileDto> {
    const [user, permissions, platformRoles] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: PROFILE_FIELDS,
      }),
      this.platformAuthorization.listPermissions(userId),
      this.platformAuthorization.listRoleKeys(userId),
    ]);

    if (!user) {
      throw this.userNotFound();
    }

    this.assertActive(user.status);

    return toUserProfile({ ...user, permissions, platformRoles });
  }

  async updateProfile(userId: string, dto: UpdateUserDto): Promise<UserProfileDto> {
    if (!EDITABLE_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(dto, field))) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Validation failed.',
        details: [
          { property: 'body', constraints: { editableFields: 'at least one field is required' } },
        ],
      });
    }

    if (dto.avatarUrl !== undefined && dto.avatarUrl !== null && dto.avatarUrl.startsWith('users/')) {
      // A storage path must belong to the caller; foreign or traversing paths are rejected.
      if (!isUserStoragePath(userId, dto.avatarUrl)) {
        throw new BadRequestException({
          code: ERROR_CODES.BAD_REQUEST,
          message: 'The avatar storage path is not accessible.',
        });
      }
    }

    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, avatarUrl: true },
    });

    if (!current) {
      throw this.userNotFound();
    }

    this.assertActive(current.status);

    const data: Partial<UpdateUserDto> = {};

    for (const field of EDITABLE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(dto, field)) {
        Object.assign(data, { [field]: dto[field] });
      }
    }

    try {
      const [updated, permissions, platformRoles] = await Promise.all([
        this.prisma.user.update({
          where: { id: userId },
          data,
          select: PROFILE_FIELDS,
        }),
        this.platformAuthorization.listPermissions(userId),
        this.platformAuthorization.listRoleKeys(userId),
      ]);

      await this.removeReplacedAvatar(userId, current.avatarUrl, updated.avatarUrl);

      return toUserProfile({ ...updated, permissions, platformRoles });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message: 'The requested profile update conflicts with another account.',
        });
      }

      throw error;
    }
  }

  /**
   * Removes the previous uploaded avatar from Supabase Storage once the new
   * value is safely persisted, so replaced/cleared avatars never linger as
   * orphaned objects. Failures are logged and never fail the profile update.
   */
  private async removeReplacedAvatar(
    userId: string,
    previous: string | null,
    next: string | null,
  ): Promise<void> {
    if (!previous || previous === next) return;
    if (!isUserStoragePath(userId, previous)) return;
    if (!this.storage) return;
    try {
      await this.storage.remove(userId, previous);
    } catch (error) {
      this.logger.warn(
        `Failed to delete replaced avatar for user ${userId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  private assertActive(status: UserStatus): void {
    if (status === 'SUSPENDED') {
      throw new ForbiddenException({
        code: ERROR_CODES.ACCOUNT_SUSPENDED,
        message: 'This account is suspended.',
      });
    }

    if (status === 'INACTIVE') {
      throw new UnauthorizedException({
        code: ERROR_CODES.SESSION_REVOKED,
        message: 'The session is no longer active.',
      });
    }
  }

  private userNotFound(): NotFoundException {
    return new NotFoundException({
      code: ERROR_CODES.USER_NOT_FOUND,
      message: 'The user was not found.',
    });
  }
}
