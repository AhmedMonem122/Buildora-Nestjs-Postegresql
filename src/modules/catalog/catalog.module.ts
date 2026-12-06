import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { PublicCatalogController } from './public-catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [PublicCatalogController, CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
