import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsUUID } from 'class-validator';

export class SetDefiningAttributesDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsUUID(7, { each: true })
  attributeIds!: string[];
}