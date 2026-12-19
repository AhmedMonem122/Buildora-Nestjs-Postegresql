import { Module } from '@nestjs/common';
import { PlatformAuthorizationModule } from '../../common/auth/platform-authorization.module.js';
import { EmailModule } from '../../infrastructure/email/email.module.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { CsrfService } from './csrf.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { LogoutService } from './logout.service.js';
import { PasswordHasher } from './password-hasher.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { ResendEmailVerificationService } from './resend-email-verification.service.js';
import { SecurityEventRecorder } from './security-event.recorder.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [PlatformAuthorizationModule, EmailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthTokenService,
    PasswordHasher,
    SessionService,
    AccessTokenService,
    CsrfService,
    AuthCookieService,
    RefreshTokenService,
    LogoutService,
    EmailVerificationService,
    ResendEmailVerificationService,
    PasswordRecoveryService,
    PasswordResetService,
    SecurityEventRecorder,
    CsrfGuard,
  ],
})
export class AuthModule {}
