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
import { AttributeService } from './attribute.service.js';
import { CreateAttributeDto } from './dto/create-attribute.dto.js';
import { UpdateAttributeDto } from './dto/update-attribute.dto.js';
import { CreateAttributeOptionDto } from './dto/create-attribute-option.dto.js';
import { AssignCategoryAttributeDto } from './dto/assign-category-attribute.dto.js';
import { AttributeResponseDto, AttributeOptionResponseDto } from './dto/attribute-response.dto.js';

@ApiTags('Catalog')
@ApiBearerAuth()
@Controller('catalog/attributes')
@UseGuards(PlatformAuthorizationGuard)
@RequirePlatformPermission('platform.catalog.manage')
export class AttributeController {
  constructor(private readonly attributeService: AttributeService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an attribute' })
  @ApiCreatedResponse({ type: AttributeResponseDto })
  async create(@Body() dto: CreateAttributeDto): Promise<AttributeResponseDto> {
    return this.attributeService.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List attributes' })
  @ApiOkResponse({ type: AttributeResponseDto, isArray: true })
  async list(): Promise<AttributeResponseDto[]> {
    return this.attributeService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve one attribute' })
  @ApiOkResponse({ type: AttributeResponseDto })
  async findOne(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<AttributeResponseDto> {
    return this.attributeService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an attribute' })
  @ApiOkResponse({ type: AttributeResponseDto })
  async update(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: UpdateAttributeDto,
  ): Promise<AttributeResponseDto> {
    return this.attributeService.update(id, dto);
  }

  @Post(':id/options')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add an option to an attribute' })
  @ApiCreatedResponse({ type: AttributeOptionResponseDto })
  async addOption(
    @Param('id', new ParseUUIDPipe({ version: 7 })) id: string,
    @Body() dto: CreateAttributeOptionDto,
  ): Promise<AttributeOptionResponseDto> {
    return this.attributeService.addOption(id, dto);
  }

  @Post(':attributeId/categories/:categoryId')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Assign an attribute to a category' })
  async assign(
    @Param('attributeId', new ParseUUIDPipe({ version: 7 })) attributeId: string,
    @Param('categoryId', new ParseUUIDPipe({ version: 7 })) categoryId: string,
    @Body() dto: AssignCategoryAttributeDto,
  ): Promise<{ categoryId: string; attributeId: string; isRequired: boolean }> {
    return this.attributeService.assignToCategory(categoryId, attributeId, dto);
  }

  @Delete(':attributeId/categories/:categoryId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unassign an attribute from a category' })
  @ApiNoContentResponse()
  async unassign(
    @Param('attributeId', new ParseUUIDPipe({ version: 7 })) attributeId: string,
    @Param('categoryId', new ParseUUIDPipe({ version: 7 })) categoryId: string,
  ): Promise<void> {
    return this.attributeService.unassignFromCategory(categoryId, attributeId);
  }
}