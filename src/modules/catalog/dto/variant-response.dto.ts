import { ApiProperty } from '@nestjs/swagger';
import { VariantStatus } from '../../../generated/prisma/enums.js';

export class VariantValueResponseDto {
  @ApiProperty()
  attributeId!: string;

  @ApiProperty({ nullable: true })
  textValue!: string | null;

  @ApiProperty({ nullable: true })
  numberValue!: number | null;

  @ApiProperty({ nullable: true })
  booleanValue!: boolean | null;
}

export class VariantResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  productId!: string;

  @ApiProperty()
  isDefault!: boolean;

  @ApiProperty({ enum: VariantStatus })
  status!: VariantStatus;

  @ApiProperty()
  identityKey!: string;

  @ApiProperty({ type: () => VariantValueResponseDto, isArray: true })
  values!: VariantValueResponseDto[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}