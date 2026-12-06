import { ApiProperty } from '@nestjs/swagger';
import { IsDefined, IsUUID, ValidateIf } from 'class-validator';

export class ReparentCategoryDto {
  @ApiProperty({
    example: '11111111-1111-4111-8111-111111111111',
    nullable: true,
    description: 'Required. Explicit null moves the category to root. Otherwise a UUID v7.',
  })
  @IsDefined()
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID(7)
  parentId!: string | null;
}
