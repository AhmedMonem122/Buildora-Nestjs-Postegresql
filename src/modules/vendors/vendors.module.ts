import { Module } from '@nestjs/common';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';
import { VendorsController } from './vendors.controller.js';
import { VendorsService } from './vendors.service.js';
import { VendorListingController } from './vendor-listing.controller.js';
import { VendorListingService } from './vendor-listing.service.js';
import { VendorShippingRateController } from './vendor-shipping-rate.controller.js';
import { VendorShippingRateService } from './vendor-shipping-rate.service.js';

@Module({
  controllers: [VendorsController, VendorListingController, VendorShippingRateController],
  providers: [
    VendorsService,
    VendorAuthorizationService,
    VendorAuthorizationGuard,
    VendorListingService,
    VendorShippingRateService,
  ],
  exports: [VendorAuthorizationService, VendorAuthorizationGuard, VendorListingService],
})
export class VendorsModule {}
