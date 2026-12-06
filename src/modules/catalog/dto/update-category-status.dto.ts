import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { CategoryStatus } from '../../../generated/prisma/client.js';

export class UpdateCategoryStatusDto {
  @ApiProperty({ enum: CategoryStatus, example: CategoryStatus.ACTIVE })
  @IsEnum(CategoryStatus)
  status!: CategoryStatus;
}
