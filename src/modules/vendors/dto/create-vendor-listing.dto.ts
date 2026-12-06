import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateVendorListingDto {
  @ApiProperty()
  @IsUUID(7)
  variantId!: string;
}