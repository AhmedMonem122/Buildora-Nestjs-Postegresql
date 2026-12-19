import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { PublicCatalogController } from './public-catalog.controller.js';
import { MarketplaceController } from './marketplace.controller.js';
import { CatalogService } from './catalog.service.js';
import { AttributeController } from './attribute.controller.js';
import { AttributeService } from './attribute.service.js';
import { ProductController } from './product.controller.js';
import { ProductService } from './product.service.js';
import { ProductVariantController } from './product-variant.controller.js';
import { ProductVariantService } from './product-variant.service.js';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [PublicCatalogController, MarketplaceController, CatalogController, AttributeController, ProductController, ProductVariantController],
  providers: [CatalogService, AttributeService, ProductService, ProductVariantService],
  exports: [CatalogService, AttributeService, ProductService, ProductVariantService],
})
export class CatalogModule {}
