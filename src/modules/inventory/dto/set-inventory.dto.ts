import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

export class SetInventoryDto {
  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  quantity!: number;
}