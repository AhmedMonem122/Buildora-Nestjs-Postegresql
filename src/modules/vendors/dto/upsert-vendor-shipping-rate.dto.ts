import { ApiProperty } from '@nestjs/swagger';
import { IsNumber, Min } from 'class-validator';

export class UpsertVendorShippingRateDto {
  @ApiProperty({ minimum: 0, example: 5.5 })
  @IsNumber()
  @Min(0)
  fee!: number;
}
