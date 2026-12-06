import { ApiProperty } from '@nestjs/swagger';
import { AttributeMode, AttributeDataType } from '../../../generated/prisma/enums.js';

export class AttributeOptionResponseDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Red' })
  label!: string;

  @ApiProperty({ example: '2026-12-07T00:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-07T00:00:00.000Z' })
  updatedAt!: Date;
}

export class AttributeResponseDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ enum: AttributeMode, example: AttributeMode.PREDEFINED_ONLY })
  mode!: AttributeMode;

  @ApiProperty({ enum: AttributeDataType, example: AttributeDataType.TEXT })
  dataType!: AttributeDataType;

  @ApiProperty({ type: () => AttributeOptionResponseDto, isArray: true })
  options!: AttributeOptionResponseDto[];

  @ApiProperty({ example: '2026-12-07T00:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-07T00:00:00.000Z' })
  updatedAt!: Date;
}