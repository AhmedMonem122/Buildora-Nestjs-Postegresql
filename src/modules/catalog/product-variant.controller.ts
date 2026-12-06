import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePlatformPermission } from '../../common/decorators/require-platform-permission.decorator.js';
import { PlatformAuthorizationGuard } from '../../common/auth/platform-authorization.guard.js';
import { ProductVariantService } from './product-variant.service.js';
import { SetDefiningAttributesDto } from './dto/set-defining-attributes.dto.js';
import { CreateVariantDto } from './dto/create-variant.dto.js';
import { VariantResponseDto } from './dto/variant-response.dto.js';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('catalog/products/:productId/variants')
@UseGuards(PlatformAuthorizationGuard)
@RequirePlatformPermission('platform.catalog.manage')
export class ProductVariantController {
  constructor(private readonly service: ProductVariantService) {}

  @Put('defining-attributes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set variant-defining attributes for a product' })
  @ApiOkResponse({ type: [String] })
  async setDefining(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
    @Body() dto: SetDefiningAttributesDto,
  ): Promise<string[]> {
    return this.service.setDefiningAttributes(productId, dto);
  }

  @Get('defining-attributes')
  @ApiOperation({ summary: 'Get variant-defining attributes' })
  @ApiOkResponse({ type: [String] })
  async getDefining(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
  ): Promise<string[]> {
    return this.service.getDefiningAttributes(productId);
  }

  @Get()
  @ApiOperation({ summary: 'List variants' })
  @ApiOkResponse({ type: VariantResponseDto, isArray: true })
  async list(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
  ): Promise<VariantResponseDto[]> {
    return this.service.list(productId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a variant' })
  @ApiCreatedResponse({ type: VariantResponseDto })
  async create(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
    @Body() dto: CreateVariantDto,
  ): Promise<VariantResponseDto> {
    return this.service.create(productId, dto);
  }

  @Get(':variantId')
  @ApiOperation({ summary: 'Retrieve one variant' })
  @ApiOkResponse({ type: VariantResponseDto })
  async findOne(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
    @Param('variantId', new ParseUUIDPipe({ version: 7 })) variantId: string,
  ): Promise<VariantResponseDto> {
    return this.service.findOne(productId, variantId);
  }

  @Patch(':variantId')
  @ApiOperation({ summary: 'Update a variant (DRAFT product only)' })
  @ApiOkResponse({ type: VariantResponseDto })
  async update(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
    @Param('variantId', new ParseUUIDPipe({ version: 7 })) variantId: string,
    @Body() dto: CreateVariantDto,
  ): Promise<VariantResponseDto> {
    return this.service.update(productId, variantId, dto);
  }

  @Patch(':variantId/status')
  @ApiOperation({ summary: 'Change variant status' })
  @ApiOkResponse({ type: VariantResponseDto })
  async setStatus(
    @Param('productId', new ParseUUIDPipe({ version: 7 })) productId: string,
    @Param('variantId', new ParseUUIDPipe({ version: 7 })) variantId: string,
    @Body() body: { status: 'ACTIVE' | 'INACTIVE' },
  ): Promise<VariantResponseDto> {
    return this.service.setStatus(productId, variantId, body.status);
  }
}