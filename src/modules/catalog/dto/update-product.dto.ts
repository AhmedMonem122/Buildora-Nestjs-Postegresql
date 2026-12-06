import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PRODUCT_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.normalize('NFC').trim();
}

export class UpdateProductDto {
  @ApiPropertyOptional({ example: 'Cement Bag', maxLength: PRODUCT_NAME_MAX_LENGTH })
  @Transform(({ value }) => normalizeName(value))
  @IsOptional()
  @IsString()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ example: '11111111-1111-4111-8111-111111111111' })
  @IsOptional()
  @IsUUID(7)
  primaryCategoryId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID(7, { each: true })
  additionalCategoryIds?: string[];
}