import { ApiProperty } from '@nestjs/swagger';

/** Public directory card for an ACTIVE vendor with live catalog offers. */
export class PublicVendorDto {
  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  id!: string;

  @ApiProperty({ example: 'Nile Cement Co.' })
  name!: string;

  @ApiProperty({ example: 'nile-cement-co' })
  slug!: string;

  @ApiProperty({ example: 'Cement and aggregates supplier.', nullable: true })
  description!: string | null;

  @ApiProperty({ example: 6, description: 'Distinct published products with an active offer.' })
  productCount!: number;

  @ApiProperty({ example: 9, description: 'Active offers from this vendor.' })
  offerCount!: number;
}
