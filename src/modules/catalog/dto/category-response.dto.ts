import { ApiProperty } from '@nestjs/swagger';
import { CategoryStatus } from '../../../generated/prisma/client.js';

export class CategoryResponseDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Fasteners' })
  name!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222', nullable: true })
  parentId!: string | null;

  @ApiProperty({ enum: CategoryStatus, example: CategoryStatus.ACTIVE })
  status!: CategoryStatus;

  @ApiProperty({ example: '2026-12-06T00:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-06T00:00:00.000Z' })
  updatedAt!: Date;
}

export class CategoryTreeNodeDto extends CategoryResponseDto {
  @ApiProperty({ type: () => CategoryTreeNodeDto, isArray: true })
  children!: CategoryTreeNodeDto[];
}
