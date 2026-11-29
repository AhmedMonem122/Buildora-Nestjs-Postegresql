import { Module } from '@nestjs/common';
import { AccessTokenService } from './access-token.service.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { CsrfService } from './csrf.service.js';
import { PasswordHasher } from './password-hasher.js';
import { SessionService } from './session.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthTokenService,
    PasswordHasher,
    SessionService,
    AccessTokenService,
    CsrfService,
    AuthCookieService,
  ],
})
export class AuthModule {}
