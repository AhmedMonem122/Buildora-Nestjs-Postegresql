import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { AttributeMode, AttributeDataType } from '../../../generated/prisma/enums.js';
import { ATTRIBUTE_NAME_MAX_LENGTH } from '../../../common/constants/catalog.constants.js';

function normalizeName(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.normalize('NFC').trim();
}

export class CreateAttributeDto {
  @ApiProperty({ example: 'Color', maxLength: ATTRIBUTE_NAME_MAX_LENGTH })
  @Transform(({ value }) => normalizeName(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(ATTRIBUTE_NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({ enum: AttributeMode, example: AttributeMode.PREDEFINED_ONLY })
  @IsEnum(AttributeMode)
  mode!: AttributeMode;

  @ApiProperty({ enum: AttributeDataType, example: AttributeDataType.TEXT })
  @IsEnum(AttributeDataType)
  dataType!: AttributeDataType;

  @ApiProperty({ type: [String], required: false, example: ['Red', 'Blue'] })
  @ValidateIf((_dto, value) => value !== undefined)
  options?: string[];
}