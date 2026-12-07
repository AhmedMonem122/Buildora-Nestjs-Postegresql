import { Module } from '@nestjs/common';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';
import { CouponsController } from './coupons.controller.js';
import { CouponsService } from './coupons.service.js';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [CouponsController],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}