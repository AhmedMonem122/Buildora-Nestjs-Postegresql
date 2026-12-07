import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdateShipmentDto {
  @ApiProperty({ enum: ['PENDING', 'SHIPPED', 'DELIVERED'] })
  @IsEnum(['PENDING', 'SHIPPED', 'DELIVERED'])
  status!: 'PENDING' | 'SHIPPED' | 'DELIVERED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  carrier?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  trackingNumber?: string;
}