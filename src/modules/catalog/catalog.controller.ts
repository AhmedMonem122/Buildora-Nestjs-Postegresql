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
  Query,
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
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { RenameCategoryDto } from './dto/rename-category.dto.js';
import { UpdateCategoryStatusDto } from './dto/update-category-status.dto.js';
import { ReparentCategoryDto } from './dto/reparent-category.dto.js';
import {
  AdminListCategoriesQueryDto,
  type CategoryAdminListView,
} from './dto/admin-list-categories-query.dto.js';
import { CategoryResponseDto, CategoryTreeNodeDto } from './dto/category-response.dto.js';
import { CatalogService } from './catalog.service.js';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('catalog')
@UseGuards(PlatformAuthorizationGuard)
@RequirePlatformPermission('platform.catalog.manage')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Post('categories')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a category' })
  @ApiCreatedResponse({ type: CategoryResponseDto })
  async create(@Body() dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    return this.catalogService.create(dto);
  }

  @Get('categories/admin')
  @ApiOperation({ summary: 'List categories for administration' })
  @ApiOkResponse({ type: CategoryTreeNodeDto, isArray: true })
  async list(
    @Query() query: AdminListCategoriesQueryDto,
  ): Promise<CategoryResponseDto[] | CategoryTreeNodeDto[]> {
    const view: CategoryAdminListView = query.view ?? 'tree';
    return this.catalogService.findAll(view);
  }

  @Get('categories/:id')
  @ApiOperation({ summary: 'Retrieve one category' })
  @ApiOkResponse({ type: CategoryResponseDto })
  async findOne(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
  ): Promise<CategoryResponseDto> {
    return this.catalogService.findOne(id);
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Rename a category' })
  @ApiOkResponse({ type: CategoryResponseDto })
  async rename(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: RenameCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.catalogService.rename(id, dto);
  }

  @Patch('categories/:id/status')
  @ApiOperation({ summary: 'Change category status' })
  @ApiOkResponse({ type: CategoryResponseDto })
  async updateStatus(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: UpdateCategoryStatusDto,
  ): Promise<CategoryResponseDto> {
    return this.catalogService.updateStatus(id, dto);
  }

  @Patch('categories/:id/parent')
  @ApiOperation({ summary: 'Reparent a category' })
  @ApiOkResponse({ type: CategoryResponseDto })
  async reparent(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: ReparentCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.catalogService.reparent(id, dto);
  }
}
