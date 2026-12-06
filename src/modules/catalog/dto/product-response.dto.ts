import { ApiProperty } from '@nestjs/swagger';
import { ProductStatus } from '../../../generated/prisma/enums.js';

export class ProductResponseDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Cement Bag' })
  name!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  primaryCategoryId!: string;

  @ApiProperty({ type: [String], example: ['33333333-3333-4333-8333-333333333333'] })
  additionalCategoryIds!: string[];

  @ApiProperty({ enum: ProductStatus, example: ProductStatus.DRAFT })
  status!: ProductStatus;

  @ApiProperty({ example: '2026-12-08T00:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-08T00:00:00.000Z' })
  updatedAt!: Date;
}