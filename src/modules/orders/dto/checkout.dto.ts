import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/**
 * Checkout body. Shipping fees are vendor-defined and resolved server-side;
 * this DTO deliberately has no field that can carry a shipping amount.
 */
export class CheckoutDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;
}
