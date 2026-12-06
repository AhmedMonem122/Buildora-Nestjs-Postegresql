import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CATEGORY_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeCategoryName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  return value.normalize('NFC').trim();
}

export class RenameCategoryDto {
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
}
