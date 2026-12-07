import { ApiProperty } from '@nestjs/swagger';

export class CartItemResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() listingId!: string;
  @ApiProperty() quantity!: number;
}

export class CartResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: () => CartItemResponseDto, isArray: true }) items!: CartItemResponseDto[];
}