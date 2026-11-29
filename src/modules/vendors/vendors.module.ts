import { Module } from '@nestjs/common';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';
import { VendorsController } from './vendors.controller.js';
import { VendorsService } from './vendors.service.js';

@Module({
  controllers: [VendorsController],
  providers: [VendorsService, VendorAuthorizationService, VendorAuthorizationGuard],
  exports: [VendorAuthorizationService, VendorAuthorizationGuard],
})
export class VendorsModule {}
