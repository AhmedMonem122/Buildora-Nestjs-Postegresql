import { Module } from '@nestjs/common';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';
import { VendorsController } from './vendors.controller.js';
import { VendorsService } from './vendors.service.js';
import { VendorListingController } from './vendor-listing.controller.js';
import { VendorListingService } from './vendor-listing.service.js';

@Module({
  controllers: [VendorsController, VendorListingController],
  providers: [VendorsService, VendorAuthorizationService, VendorAuthorizationGuard, VendorListingService],
  exports: [VendorAuthorizationService, VendorAuthorizationGuard, VendorListingService],
})
export class VendorsModule {}
