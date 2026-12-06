import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { PRODUCT_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.normalize('NFC').trim();
}

export class CreateProductDto {
  @ApiProperty({ example: 'Cement Bag', maxLength: PRODUCT_NAME_MAX_LENGTH })
  @Transform(({ value }) => normalizeName(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111', description: 'UUID v7 of the primary category.' })
  @IsUUID(7)
  primaryCategoryId!: string;

  @ApiPropertyOptional({ type: [String], example: ['22222222-2222-4222-8222-222222222222'] })
  @IsOptional()
  @IsArray()
  @IsUUID(7, { each: true })
  additionalCategoryIds?: string[];
}