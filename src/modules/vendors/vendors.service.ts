import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import {
  VendorMemberStatus,
  VendorStatus,
  type UserStatus,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateVendorDto } from './dto/create-vendor.dto.js';
import type { VendorMembershipSummaryDto } from './dto/vendor-membership-summary.dto.js';
import type { VendorResponseDto } from './dto/vendor-response.dto.js';
import { toVendorResponse, VENDOR_RESPONSE_FIELDS } from './vendor-response.mapper.js';
import { isVendorSlugConflict } from './vendor-slug-conflict.js';
import { buildVendorSlugCandidates } from './vendor-slug.js';

interface LockedCreator {
  id: string;
  status: UserStatus;
  emailVerifiedAt: Date | null;
}

@Injectable()
export class VendorsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Vendors where the authenticated user holds an ACTIVE membership. */
  async listMine(userId: string): Promise<VendorMembershipSummaryDto[]> {
    const memberships = await this.prisma.vendorMember.findMany({
      where: { userId, status: VendorMemberStatus.ACTIVE },
      orderBy: { joinedAt: 'asc' },
      select: {
        vendor: {
          select: { id: true, name: true, slug: true, description: true, status: true },
        },
        roles: {
          select: {
            vendorRole: { select: { key: true, name: true, isOwner: true } },
          },
        },
      },
    });

    return memberships.map((membership) => ({
      ...membership.vendor,
      roles: membership.roles.map((assignment) => assignment.vendorRole),
    }));
  }

  async create(userId: string, dto: CreateVendorDto): Promise<VendorResponseDto> {
    for (const slug of buildVendorSlugCandidates(dto.name)) {
      try {
        return await this.provision(userId, dto, slug);
      } catch (error: unknown) {
        if (!isVendorSlugConflict(error)) {
          throw error;
        }
      }
    }

    throw this.conflict();
  }

  private async provision(
    userId: string,
    dto: CreateVendorDto,
    slug: string,
  ): Promise<VendorResponseDto> {
    return this.prisma.$transaction(async (tx): Promise<VendorResponseDto> => {
      const locked = await tx.$queryRaw<LockedCreator[]>`
        SELECT id, status, email_verified_at AS "emailVerifiedAt"
        FROM users
        WHERE id = ${userId}::uuid
        FOR KEY SHARE
      `;

      const creator = locked[0];

      if (!creator) {
        throw this.userStateInvalid();
      }

      this.assertEligible(creator);

      const joinedAt = new Date();

      const vendor = await tx.vendor.create({
        data: {
          name: dto.name,
          slug,
          description: dto.description ?? null,
          email: dto.contactEmail ?? null,
          phone: dto.phone ?? null,
          status: VendorStatus.PENDING,
          verifiedAt: null,
          suspendedAt: null,
        },
        select: VENDOR_RESPONSE_FIELDS,
      });

      const ownerRole = await tx.vendorRole.create({
        data: {
          vendorId: vendor.id,
          key: 'OWNER',
          name: 'Owner',
          description: null,
          isSystem: true,
          isOwner: true,
        },
      });

      const membership = await tx.vendorMember.create({
        data: {
          vendorId: vendor.id,
          userId,
          status: VendorMemberStatus.ACTIVE,
          joinedAt,
          invitedByUserId: null,
        },
      });

      await tx.vendorMemberRole.create({
        data: {
          vendorId: vendor.id,
          vendorMemberId: membership.id,
          vendorRoleId: ownerRole.id,
          assignedByUserId: userId,
        },
      });

      return toVendorResponse(vendor);
    });
  }

  private assertEligible(creator: LockedCreator): void {
    if (creator.status === 'SUSPENDED') {
      throw this.accountSuspended();
    }

    if (creator.status === 'INACTIVE') {
      throw this.userStateInvalid();
    }

    if (creator.emailVerifiedAt === null) {
      throw this.emailNotVerified();
    }
  }

  private accountSuspended(): ForbiddenException {
    return new ForbiddenException({
      code: ERROR_CODES.ACCOUNT_SUSPENDED,
      message: 'This account is suspended.',
    });
  }

  private emailNotVerified(): ForbiddenException {
    return new ForbiddenException({
      code: ERROR_CODES.EMAIL_NOT_VERIFIED,
      message: 'Email verification is required.',
    });
  }

  private userStateInvalid(): ConflictException {
    return new ConflictException({
      code: ERROR_CODES.USER_STATE_INVALID,
      message: 'The account is no longer in an eligible state.',
    });
  }

  private conflict(): ConflictException {
    return new ConflictException({
      code: ERROR_CODES.CONFLICT,
      message: 'A record with the same unique value already exists.',
    });
  }
}
