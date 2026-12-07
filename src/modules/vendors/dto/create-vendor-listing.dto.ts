import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, IsString, IsUUID, Min } from 'class-validator';

export class CreateVendorListingDto {
  @ApiProperty()
  @IsUUID(7)
  variantId!: string;

  @ApiProperty({ minimum: 0 })
  @IsNumber()
  @Min(0)
  price!: number;

  @ApiProperty({ example: 'USD' })
  @IsString()
  currency!: string;
}