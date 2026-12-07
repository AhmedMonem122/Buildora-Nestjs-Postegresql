import { Module } from '@nestjs/common';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}