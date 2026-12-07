import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ShippingFeeEntry {
  @ApiProperty()
  @IsUUID(7)
  vendorId!: string;

  @ApiProperty({ minimum: 0 })
  @IsNumber()
  @Min(0)
  amount!: number;
}

export class CheckoutDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ type: () => ShippingFeeEntry, isArray: true })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ShippingFeeEntry)
  shippingFees?: ShippingFeeEntry[];
}