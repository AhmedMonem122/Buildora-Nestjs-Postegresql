import { ApiProperty } from '@nestjs/swagger';
import type { UserStatus } from '../../../generated/prisma/client.js';

/** Dedicated `/users/me` response type; credentials and internal fields cannot leak. */
export class UserProfileDto {
  @ApiProperty({ example: '9f2c3d84-5a2d-4a35-9b9e-5be8a9e9a9cd' })
  id!: string;

  @ApiProperty({ example: 'buyer@example.com' })
  email!: string;

  @ApiProperty({ example: 'Alice' })
  firstName!: string;

  @ApiProperty({ example: 'Nakamura' })
  lastName!: string;

  @ApiProperty({ example: '+12025550123', nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'https://cdn.example.test/avatars/alice.png', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  status!: UserStatus;

  @ApiProperty({ example: null, nullable: true })
  emailVerifiedAt!: Date | null;

  @ApiProperty({ example: '2026-11-26T20:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({
    example: ['platform.admin.view'],
    description: 'Platform permission keys granted to the user. Empty array when none.',
  })
  permissions!: string[];

  @ApiProperty({
    example: ['SUPER_ADMIN'],
    description: 'Platform role keys assigned to the user. Empty array when none.',
  })
  platformRoles!: string[];
}
