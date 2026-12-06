import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ATTRIBUTE_OPTION_LABEL_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeLabel(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.normalize('NFC').trim();
}

export class CreateAttributeOptionDto {
  @ApiProperty({ example: 'Red', maxLength: ATTRIBUTE_OPTION_LABEL_MAX_LENGTH })
  @Transform(({ value }) => normalizeLabel(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(ATTRIBUTE_OPTION_LABEL_MAX_LENGTH)
  label!: string;
}