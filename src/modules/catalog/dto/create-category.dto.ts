import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { CATEGORY_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeCategoryName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  return value.normalize('NFC').trim();
}

export class CreateCategoryDto {
  @ApiProperty({
    example: 'Fasteners',
    description: 'NFC-normalized and trimmed before validation; maximum 120 characters.',
    maxLength: CATEGORY_NAME_MAX_LENGTH,
  })
  @Transform(({ value }) => normalizeCategoryName(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({
    example: '11111111-1111-4111-8111-111111111111',
    required: false,
    nullable: true,
    description: 'Omitted or null creates a root category. Otherwise a UUID v7.',
  })
  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsUUID(7)
  parentId?: string | null;
}
