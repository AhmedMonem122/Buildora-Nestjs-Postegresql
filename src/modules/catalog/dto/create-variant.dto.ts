import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { VariantValueDto } from './variant-value.dto.js';

export class CreateVariantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiProperty({ type: () => VariantValueDto, isArray: true })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantValueDto)
  values!: VariantValueDto[];
}