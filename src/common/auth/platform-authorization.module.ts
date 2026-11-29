import { Module } from '@nestjs/common';
import { PlatformAuthorizationGuard } from './platform-authorization.guard.js';
import { PlatformAuthorizationService } from './platform-authorization.service.js';

/**
 * Reusable, module-local platform authorization foundation. Future Catalog
 * modules import this module and explicitly apply the exported guard.
 */
@Module({
  providers: [PlatformAuthorizationService, PlatformAuthorizationGuard],
  exports: [PlatformAuthorizationService, PlatformAuthorizationGuard],
})
export class PlatformAuthorizationModule {}
