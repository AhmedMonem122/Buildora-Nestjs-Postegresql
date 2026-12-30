import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * A messageable target returned by `GET /conversations/contacts`.
 * Vendors are addressed by `vendorId` (the backend resolves the contact person),
 * customers by `userId` (only visible to vendors they have ordered from).
 */
export class MessagingContactDto {
  @ApiProperty({ example: 'vendor:01900000-0000-7000-8000-000000000001' })
  key!: string;

  @ApiProperty({ enum: ['vendor', 'customer'], example: 'vendor' })
  kind!: 'vendor' | 'customer';

  @ApiProperty({ example: 'Nile Cement Co.' })
  name!: string;

  @ApiPropertyOptional({ example: 'Cement and aggregates supplier.', nullable: true })
  subtitle!: string | null;

  @ApiPropertyOptional({ example: '01900000-0000-7000-8000-000000000001', nullable: true })
  vendorId!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  userId!: string | null;
}
