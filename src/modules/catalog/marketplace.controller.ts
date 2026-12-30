import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { ProductService } from './product.service.js';
import { PublicProductDto } from './dto/public-product.dto.js';
import { PublicVendorDto } from './dto/public-vendor.dto.js';

/**
 * Public, read-only marketplace catalog.
 *
 * Exposes only PUBLISHED products with ACTIVE variants and ACTIVE offers from
 * ACTIVE vendors. Draft and archived products never appear here.
 */
@ApiTags('Marketplace')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly productService: ProductService) {}

  @Public()
  @Get('vendors')
  @ApiOperation({ summary: 'List active vendors with live catalog offers' })
  @ApiOkResponse({ type: PublicVendorDto, isArray: true })
  async vendors(): Promise<PublicVendorDto[]> {
    return this.productService.findActiveVendors();
  }

  @Public()
  @Get('products')
  @ApiOperation({ summary: 'List published products with active vendor offers' })
  @ApiOkResponse({ type: PublicProductDto, isArray: true })
  async list(): Promise<PublicProductDto[]> {
    return this.productService.findPublished();
  }

  @Public()
  @Get('products/:id')
  @ApiOperation({ summary: 'Retrieve one published product with active vendor offers' })
  @ApiOkResponse({ type: PublicProductDto })
  @ApiNotFoundResponse({ description: 'Product not found or not published' })
  async findOne(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<PublicProductDto> {
    return this.productService.findPublishedOne(id);
  }
}
