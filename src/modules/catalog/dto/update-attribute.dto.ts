import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { AttributeMode } from '../../../generated/prisma/enums.js';
import { ATTRIBUTE_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.normalize('NFC').trim();
}

export class UpdateAttributeDto {
  @ApiPropertyOptional({ example: 'Color', maxLength: ATTRIBUTE_NAME_MAX_LENGTH })
  @Transform(({ value }) => normalizeName(value))
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ATTRIBUTE_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ enum: AttributeMode })
  @IsOptional()
  @IsEnum(AttributeMode)
  mode?: AttributeMode;
}