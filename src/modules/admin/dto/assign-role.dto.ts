import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';

export class AssignRoleDto {
  @ApiProperty({ example: 'SUPER_ADMIN', description: 'The platform role key to assign.' })
  @IsString()
  @IsNotEmpty()
  roleKey!: string;
}
