import { ApiProperty } from '@nestjs/swagger';

export class PublicOfferDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  vendorId!: string;

  @ApiProperty({ example: 'Nile Cement Co.' })
  vendorName!: string;

  @ApiProperty({ example: 'nile-cement' })
  vendorSlug!: string;

  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  variantId!: string;

  @ApiProperty({ example: 12.5 })
  price!: number;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({ example: true })
  inStock!: boolean;

  @ApiProperty({ example: 40 })
  availableQuantity!: number;
}

export class PublicVariantDto {
  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  id!: string;

  @ApiProperty({ example: true })
  isDefault!: boolean;
}

export class PublicProductDto {
  @ApiProperty({ example: '44444444-4444-4444-8444-444444444444' })
  id!: string;

  @ApiProperty({ example: 'Portland cement 50kg' })
  name!: string;

  @ApiProperty({ example: '55555555-5555-4555-8555-555555555555' })
  primaryCategoryId!: string;

  @ApiProperty({ type: String, isArray: true })
  additionalCategoryIds!: string[];

  @ApiProperty({ example: 'PUBLISHED' })
  status!: 'PUBLISHED';

  @ApiProperty({ type: () => PublicOfferDto, isArray: true })
  offers!: PublicOfferDto[];

  @ApiProperty({ type: () => PublicVariantDto, isArray: true })
  variants!: PublicVariantDto[];

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  updatedAt!: Date;
}
