import { ApiProperty } from '@nestjs/swagger';

export class PublicCategoryNodeDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'Fasteners' })
  name!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222', nullable: true })
  parentId!: string | null;

  @ApiProperty({ type: () => PublicCategoryNodeDto, isArray: true })
  children!: PublicCategoryNodeDto[];
}
