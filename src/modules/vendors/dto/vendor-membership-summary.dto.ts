import { ApiProperty } from '@nestjs/swagger';

export class VendorMembershipRoleDto {
  @ApiProperty({ example: 'OWNER' })
  key!: string;

  @ApiProperty({ example: 'Owner' })
  name!: string;

  @ApiProperty({ example: true })
  isOwner!: boolean;
}

/** A vendor organization the authenticated user is an active member of. */
export class VendorMembershipSummaryDto {
  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  id!: string;

  @ApiProperty({ example: 'Nile Cement Co.' })
  name!: string;

  @ApiProperty({ example: 'nile-cement-co' })
  slug!: string;

  @ApiProperty({ example: 'Cement and aggregates supplier.', nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE'], example: 'ACTIVE' })
  status!: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

  @ApiProperty({ type: () => VendorMembershipRoleDto, isArray: true })
  roles!: VendorMembershipRoleDto[];
}
