import { ApiProperty } from '@nestjs/swagger';
import { VendorListingStatus } from '../../../generated/prisma/enums.js';

export class VendorListingResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  vendorId!: string;

  @ApiProperty()
  variantId!: string;

  @ApiProperty({ enum: VendorListingStatus })
  status!: VendorListingStatus;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}