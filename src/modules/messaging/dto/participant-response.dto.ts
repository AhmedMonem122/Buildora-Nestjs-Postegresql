import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ParticipantResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  userId!: string;

  @ApiPropertyOptional()
  vendorId!: string | null;

  @ApiProperty()
  joinedAt!: Date;

  @ApiPropertyOptional()
  lastReadAt!: Date | null;
}