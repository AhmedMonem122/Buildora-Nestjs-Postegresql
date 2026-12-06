import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ParticipantDto {
  @ApiProperty()
  @IsUUID('7')
  userId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('7')
  vendorId?: string;
}

export class CreateConversationDto {
  @ApiPropertyOptional({ enum: ['DIRECT', 'GROUP'] })
  @IsOptional()
  @IsString()
  type?: 'DIRECT' | 'GROUP';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiProperty({ type: [ParticipantDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ParticipantDto)
  participants!: ParticipantDto[];
}