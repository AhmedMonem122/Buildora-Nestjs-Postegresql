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

  @ApiPropertyOptional({
    nullable: true,
    description: 'Display name of the other party in a DIRECT conversation (vendor or user name).',
  })
  counterpartName?: string | null;

  @ApiPropertyOptional({ enum: ['vendor', 'user'], nullable: true })
  counterpartKind?: 'vendor' | 'user' | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Vendor id for vendor counterparts, user id otherwise.',
  })
  counterpartId?: string | null;
}