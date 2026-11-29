import { ApiProperty } from '@nestjs/swagger';
import type { VendorStatus } from '../../../generated/prisma/client.js';

/** Explicit public allowlist; the complete Prisma model is never serialized. */
export class VendorResponseDto {
  @ApiProperty({ example: '9f2c3d84-5a2d-4a35-9b9e-5be8a9e9a9cd' })
  id!: string;

  @ApiProperty({ example: 'Example Market' })
  name!: string;

  @ApiProperty({ example: 'example-market' })
  slug!: string;

  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE'], example: 'PENDING' })
  status!: VendorStatus;

  @ApiProperty({ example: 'contact@example.test', nullable: true })
  contactEmail!: string | null;

  @ApiProperty({ example: '+12025550123', nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'Construction materials and finishing products.', nullable: true })
  description!: string | null;

  @ApiProperty({ example: '2026-11-29T20:00:00.000Z' })
  createdAt!: Date;
}
