import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class CapturePaymentDto {
  @ApiProperty({ required: false, example: 'capture-order-123' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  idempotencyKey?: string;
}
