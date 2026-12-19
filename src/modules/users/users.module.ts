import { Module } from '@nestjs/common';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';
import { AuthCookieService } from '../auth/auth-cookie.service.js';
import { PasswordHasher } from '../auth/password-hasher.js';
import { AccountDeactivationService } from './account-deactivation.service.js';
import { PasswordChangeService } from './password-change.service.js';
import { UserService } from './user.service.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [PlatformAuthorizationModule],
  controllers: [UsersController],
  providers: [
    UserService,
    PasswordChangeService,
    AccountDeactivationService,
    PasswordHasher,
    AuthCookieService,
  ],
})
export class UsersModule {}
