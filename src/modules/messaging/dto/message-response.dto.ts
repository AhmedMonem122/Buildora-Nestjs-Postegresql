import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MessageResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  conversationId!: string;

  @ApiProperty()
  senderUserId!: string;

  @ApiPropertyOptional()
  senderVendorId!: string | null;

  @ApiPropertyOptional()
  body!: string | null;

  @ApiPropertyOptional()
  attachments!: unknown;

  @ApiProperty()
  createdAt!: Date;
}