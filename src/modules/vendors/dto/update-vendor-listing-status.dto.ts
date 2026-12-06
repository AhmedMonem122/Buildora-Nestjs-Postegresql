import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { VendorListingStatus } from '../../../generated/prisma/enums.js';

export class UpdateVendorListingStatusDto {
  @ApiProperty({ enum: VendorListingStatus })
  @IsEnum(VendorListingStatus)
  status!: VendorListingStatus;
}