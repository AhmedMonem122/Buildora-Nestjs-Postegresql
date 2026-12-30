import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ParticipantDto {
  @ApiPropertyOptional({
    description: 'Target user. Omit when addressing a vendor directly with `vendorId`.',
  })
  @IsOptional()
  @IsUUID('7')
  userId?: string;

  @ApiPropertyOptional({
    description:
      'Vendor context. When `userId` is omitted the backend resolves the vendor contact person.',
  })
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
