import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePlatformPermission } from '../../common/decorators/require-platform-permission.decorator.js';
import { PlatformAuthorizationGuard } from '../../common/auth/platform-authorization.guard.js';
import { ProductService } from './product.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('catalog/products')
@UseGuards(PlatformAuthorizationGuard)
@RequirePlatformPermission('platform.catalog.manage')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a product' })
  @ApiCreatedResponse({ type: ProductResponseDto })
  async create(@Body() dto: CreateProductDto): Promise<ProductResponseDto> {
    return this.productService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List products' })
  @ApiOkResponse({ type: ProductResponseDto, isArray: true })
  async list(): Promise<ProductResponseDto[]> {
    return this.productService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve one product' })
  @ApiOkResponse({ type: ProductResponseDto })
  async findOne(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<ProductResponseDto> {
    return this.productService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a product (DRAFT only)' })
  @ApiOkResponse({ type: ProductResponseDto })
  async update(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductResponseDto> {
    return this.productService.update(id, dto);
  }

  @Post(':id/additional-categories/:categoryId')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an additional category to a product' })
  @ApiCreatedResponse({ type: ProductResponseDto })
  async addAdditional(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Param('categoryId', new ParseUUIDPipe({ version: 7 })) categoryId: string,
  ): Promise<ProductResponseDto> {
    return this.productService.addAdditionalCategory(id, categoryId);
  }

  @Delete(':id/additional-categories/:categoryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an additional category from a product' })
  @ApiNoContentResponse()
  async removeAdditional(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Param('categoryId', new ParseUUIDPipe({ version: 7 })) categoryId: string,
  ): Promise<void> {
    return this.productService.removeAdditionalCategory(id, categoryId);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish a product' })
  @ApiOkResponse({ type: ProductResponseDto })
  async publish(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<ProductResponseDto> {
    return this.productService.publish(id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a product' })
  @ApiOkResponse({ type: ProductResponseDto })
  async archive(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<ProductResponseDto> {
    return this.productService.archive(id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore an archived product to DRAFT' })
  @ApiOkResponse({ type: ProductResponseDto })
  async restore(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<ProductResponseDto> {
    return this.productService.restore(id);
  }
}