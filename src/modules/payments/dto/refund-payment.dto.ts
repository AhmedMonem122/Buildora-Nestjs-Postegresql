import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class RefundPaymentDto {
  @ApiProperty({ required: false, example: 'Customer requested cancellation' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiProperty({ required: false, example: 'refund-order-123' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  idempotencyKey?: string;
}
