import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ConversationResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['DIRECT', 'GROUP'] })
  type!: string;

  @ApiPropertyOptional()
  subject!: string | null;

  @ApiProperty()
  createdById!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  @ApiPropertyOptional()
  unreadCount?: number;
}