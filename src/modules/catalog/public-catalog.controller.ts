import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { PublicCategoryNodeDto } from './dto/public-category-node.dto.js';
import { CatalogService } from './catalog.service.js';

@ApiTags('Catalog')
@Controller('catalog')
export class PublicCatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'List publicly visible categories' })
  @ApiOkResponse({ type: PublicCategoryNodeDto, isArray: true })
  async list(): Promise<PublicCategoryNodeDto[]> {
    return this.catalogService.findPublicCategories();
  }
}
