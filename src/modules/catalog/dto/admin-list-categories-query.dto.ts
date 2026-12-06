import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

export type CategoryAdminListView = 'tree' | 'flat';

export class AdminListCategoriesQueryDto {
  @ApiPropertyOptional({ enum: ['tree', 'flat'], default: 'tree' })
  @IsOptional()
  @IsEnum(['tree', 'flat'])
  view?: CategoryAdminListView;
}
