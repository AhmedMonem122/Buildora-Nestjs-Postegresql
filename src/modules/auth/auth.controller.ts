import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AllowRevokedSession } from '../../common/auth/allow-revoked-session.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import {
  AUTH_CSRF_RATE_LIMITS,
  AUTH_FORGOT_PASSWORD_RATE_LIMITS,
  AUTH_LOGIN_RATE_LIMITS,
  AUTH_LOGOUT_RATE_LIMITS,
  AUTH_REFRESH_RATE_LIMITS,
  AUTH_RESET_PASSWORD_RATE_LIMITS,
  AUTH_REGISTER_RATE_LIMITS,
  AUTH_RESEND_VERIFICATION_RATE_LIMITS,
  AUTH_VERIFY_EMAIL_RATE_LIMITS,
} from '../../common/constants/auth.constants.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  FailClosedRateLimit,
  RateLimitTargets,
} from '../../common/rate-limit/rate-limit.decorator.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { AuthService } from './auth.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { EmailVerificationService } from './email-verification.service.js';
import { LogoutService } from './logout.service.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginUserDto } from './dto/login-user.dto.js';
import { PublicUserDto } from './dto/public-user.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ResendVerificationDto } from './dto/resend-verification.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { readCookieValue } from './refresh-credential.js';
import { ResendEmailVerificationService } from './resend-email-verification.service.js';
import { PasswordResetService } from './password-reset.service.js';
import {
  type RefreshResult,
  RefreshTokenService,
  TokenReuseDetectedException,
} from './refresh-token.service.js';

interface RegisterResponse {
  user: PublicUserDto;
}

interface CsrfResponse {
  csrfToken: string;
}

interface CookieModeLoginResponse {
  user: PublicUserDto;
  accessToken: string;
  csrfToken: string;
  expiresIn: number;
}

interface BodyModeLoginResponse {
  user: PublicUserDto;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

type LoginResponse = CookieModeLoginResponse | BodyModeLoginResponse;

interface CookieModeRefreshResponse {
  accessToken: string;
  csrfToken: string;
  expiresIn: number;
}

interface BodyModeRefreshResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

type RefreshResponse = CookieModeRefreshResponse | BodyModeRefreshResponse;

interface LogoutResponse {
  loggedOut: true;
}

interface LogoutAllResponse {
  revokedSessions: number;
}

interface VerifyEmailResponse {
  verified: true;
}

interface ResendVerificationResponse {
  message: string;
}

interface ForgotPasswordResponse {
  message: string;
}

interface ResetPasswordResponse {
  message: string;
}

const RESEND_VERIFICATION_MESSAGE = 'The request was accepted.';
const FORGOT_PASSWORD_MESSAGE = 'If an account exists, a reset link was sent.';
const RESET_PASSWORD_MESSAGE = 'Password reset successfully.';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authCookieService: AuthCookieService,
    private readonly refreshTokenService: RefreshTokenService,
    private readonly logoutService: LogoutService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly resendEmailVerificationService: ResendEmailVerificationService,
    private readonly passwordRecoveryService: PasswordRecoveryService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_REGISTER_RATE_LIMITS)
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register a user',
    description:
      'Creates an ACTIVE user and an email-verification token. No tokens are issued and no privileged platform role is assigned.',
  })
  @ApiCreatedResponse({
    description: 'The user was registered.',
    schema: {
      example: {
        success: true,
        data: {
          user: {
            id: '9f2c3d84-5a2d-4a35-9b9e-5be8a9e9a9cd',
            email: 'buyer@example.com',
            firstName: 'Alice',
            lastName: 'Nakamura',
            status: 'ACTIVE',
            emailVerifiedAt: null,
            createdAt: '2026-11-26T20:00:00.000Z',
          },
        },
      },
    },
  })
  @ApiConflictResponse({
    description: 'The canonical email address is already registered.',
    schema: {
      example: {
        success: false,
        error: {
          code: 'EMAIL_ALREADY_REGISTERED',
          message: 'An account with this email address already exists.',
        },
      },
    },
  })
  async register(@Body() dto: RegisterUserDto): Promise<RegisterResponse> {
    return { user: await this.authService.register(dto) };
  }

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_VERIFY_EMAIL_RATE_LIMITS)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify an email address',
    description:
      'Atomically consumes a single-use EMAIL_VERIFICATION token and marks the owning active account email as verified. No credentials, roles, or account status changes are issued.',
  })
  @ApiOkResponse({
    description: 'The email address was verified.',
    schema: { example: { success: true, data: { verified: true } } },
  })
  @ApiBadRequestResponse({
    description: 'The token is malformed, unknown, expired, consumed, or unusable.',
    schema: {
      example: {
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'The token is invalid or has expired.' },
      },
    },
  })
  async verifyEmail(@Body() dto: VerifyEmailDto): Promise<VerifyEmailResponse> {
    await this.emailVerificationService.verifyEmail(dto.token);

    return { verified: true };
  }

  @ApiBearerAuth()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_RESEND_VERIFICATION_RATE_LIMITS)
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Resend the email verification message',
    description:
      'Authenticated, privacy-preserving replacement of the current verification link. Unknown, already-verified, and ineligible accounts are indistinguishable no-ops; no credentials, roles, or status changes are issued.',
  })
  @ApiAcceptedResponse({
    description: 'The request was accepted; no account state is disclosed.',
    schema: {
      example: {
        success: true,
        data: { message: RESEND_VERIFICATION_MESSAGE },
      },
    },
  })
  async resendVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ResendVerificationDto,
  ): Promise<ResendVerificationResponse> {
    await this.resendEmailVerificationService.resend(user.userId, dto.email);

    return { message: RESEND_VERIFICATION_MESSAGE };
  }

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_FORGOT_PASSWORD_RATE_LIMITS)
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Request a password reset link',
    description:
      'Always returns the same 202. A single-use link is issued and delivered only for an ACTIVE account; delivery failures never change the response.',
  })
  @ApiAcceptedResponse({
    description: 'The request was accepted; no account state is disclosed.',
    schema: { example: { success: true, data: { message: FORGOT_PASSWORD_MESSAGE } } },
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<ForgotPasswordResponse> {
    await this.passwordRecoveryService.forgotPassword(dto.email);

    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_RESET_PASSWORD_RATE_LIMITS)
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset a password with a single-use token',
    description:
      'Consumes one PASSWORD_RESET token, applies the password policy, and revokes every session and outstanding reset token.',
  })
  @ApiOkResponse({
    description: 'The password was reset.',
    schema: { example: { success: true, data: { message: RESET_PASSWORD_MESSAGE } } },
  })
  @ApiBadRequestResponse({
    description: 'The token is malformed, unknown, expired, consumed, or superseded.',
    schema: {
      example: {
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'The token is invalid or has expired.' },
      },
    },
  })
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<ResetPasswordResponse> {
    await this.passwordResetService.resetPassword({
      token: dto.token,
      newPassword: dto.newPassword,
    });

    return { message: RESET_PASSWORD_MESSAGE };
  }

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_LOGIN_RATE_LIMITS)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log in a user',
    description:
      'Verifies credentials under a users row lock, reactivates INACTIVE accounts, and creates one session with its first refresh token. Transport shape is selected by AUTH_REFRESH_COOKIE_ENABLED.',
  })
  @ApiOkResponse({
    description: 'Authenticated successfully.',
    schema: {
      example: {
        success: true,
        data: {
          user: {
            id: '9f2c3d84-5a2d-4a35-9b9e-5be8a9e9a9cd',
            email: 'buyer@example.com',
            firstName: 'Alice',
            lastName: 'Nakamura',
            status: 'ACTIVE',
            emailVerifiedAt: null,
            createdAt: '2026-11-26T20:00:00.000Z',
          },
          accessToken: '<jwt>',
          csrfToken: '<session-bound-csrf-token>',
          expiresIn: 900,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'The request failed DTO validation (including an over-size password).',
  })
  @ApiUnauthorizedResponse({
    description: 'The email or password is invalid.',
    schema: {
      example: {
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'The account is suspended.',
    schema: {
      example: {
        success: false,
        error: { code: 'ACCOUNT_SUSPENDED', message: 'This account is suspended.' },
      },
    },
  })
  async login(
    @Body() dto: LoginUserDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    const result = await this.authService.login(dto, {
      ipAddress: request.ip ?? request.socket?.remoteAddress ?? null,
      userAgent: request.headers['user-agent'] ?? null,
    });

    if (this.authCookieService.enabled) {
      this.authCookieService.setRefreshToken(response, result.refreshToken, result.idleTtlSeconds);

      return {
        user: result.user,
        accessToken: result.accessToken,
        csrfToken: result.csrfToken as string,
        expiresIn: result.expiresIn,
      };
    }

    return {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    };
  }

  @Public()
  @UseGuards(CsrfGuard)
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_REFRESH_RATE_LIMITS)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate a refresh token',
    description:
      'Atomically consumes the presented refresh token and issues its single replacement under the owning session row lock. Transport shape is selected by AUTH_REFRESH_COOKIE_ENABLED.',
  })
  @ApiOkResponse({
    description: 'The refresh token was rotated.',
    schema: {
      example: {
        success: true,
        data: {
          accessToken: '<jwt>',
          csrfToken: '<session-bound-csrf-token>',
          expiresIn: 900,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'The request mixed transports or contained an unexpected property.',
  })
  @ApiUnauthorizedResponse({
    description:
      'The refresh token is invalid, the session is revoked or expired, or reuse was detected.',
  })
  @ApiForbiddenResponse({
    description: 'The cookie-mode Origin or CSRF check failed.',
  })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<RefreshResponse> {
    const cookieToken = readCookieValue(request, this.authCookieService.cookieName);
    const hasCookie = cookieToken !== undefined;
    const hasBodyToken = dto.refreshToken !== undefined;

    if (hasCookie && hasBodyToken) {
      throw this.validationError();
    }

    let presentedToken: string | undefined;

    if (this.authCookieService.enabled) {
      if (hasBodyToken) {
        throw this.validationError();
      }

      presentedToken = cookieToken;
    } else {
      if (hasCookie) {
        throw this.validationError();
      }

      if (!hasBodyToken) {
        throw this.validationError();
      }

      presentedToken = dto.refreshToken;
    }

    if (!presentedToken) {
      throw this.invalidRefreshToken();
    }

    let result: RefreshResult;

    try {
      result = await this.refreshTokenService.rotate(presentedToken, {
        ipAddress: request.ip ?? request.socket?.remoteAddress ?? null,
        userAgent: request.headers['user-agent'] ?? null,
      });
    } catch (error) {
      if (error instanceof TokenReuseDetectedException && this.authCookieService.enabled) {
        this.authCookieService.clearRefreshToken(response);
      }

      throw error;
    }

    if (this.authCookieService.enabled) {
      this.authCookieService.setRefreshToken(response, result.refreshToken, result.idleTtlSeconds);

      return {
        accessToken: result.accessToken,
        csrfToken: result.csrfToken as string,
        expiresIn: result.expiresIn,
      };
    }

    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    };
  }

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_CSRF_RATE_LIMITS)
  @Get('csrf')
  @ApiOperation({
    summary: 'Recover the cookie-mode CSRF token',
    description:
      'Read-only bootstrap for cookie-authenticated clients after a reload. Uses the current unconsumed refresh cookie, requires no CSRF header and no access token, changes no state, and issues no credentials.',
  })
  @ApiOkResponse({
    description: 'The current session-bound CSRF token was recovered.',
    schema: { example: { success: true, data: { csrfToken: '<session-bound-csrf-token>' } } },
  })
  @ApiUnauthorizedResponse({
    description:
      'The refresh cookie is absent, malformed, unknown, expired, revoked, or already consumed.',
    schema: {
      example: {
        success: false,
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'The refresh token is invalid.' },
      },
    },
  })
  async csrf(@Req() request: Request): Promise<CsrfResponse> {
    if (!this.authCookieService.enabled) {
      throw this.invalidRefreshToken();
    }

    const presentedToken = readCookieValue(request, this.authCookieService.cookieName);

    if (!presentedToken) {
      throw this.invalidRefreshToken();
    }

    return { csrfToken: await this.refreshTokenService.recoverCsrfToken(presentedToken) };
  }

  @ApiBearerAuth()
  @AllowRevokedSession()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_LOGOUT_RATE_LIMITS)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log out the current session',
    description:
      'Revokes the session named by the verified Bearer access token and all its unconsumed refresh tokens. Idempotent while the access token is signature-valid and unexpired; no security event or new credential is produced.',
  })
  @ApiOkResponse({
    description: 'The current session was logged out.',
    schema: { example: { success: true, data: { loggedOut: true } } },
  })
  @ApiUnauthorizedResponse({
    description: 'The access token or its session is invalid.',
    schema: {
      example: {
        success: false,
        error: { code: 'INVALID_ACCESS_TOKEN', message: 'The access token is invalid.' },
      },
    },
  })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutResponse> {
    await this.logoutService.logout(user.userId, user.sessionId);

    if (this.authCookieService.enabled) {
      this.authCookieService.clearRefreshToken(response);
    }

    return { loggedOut: true };
  }

  @ApiBearerAuth()
  @FailClosedRateLimit()
  @RateLimitTargets(AUTH_LOGOUT_RATE_LIMITS)
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log out every session for the authenticated user',
    description:
      'Atomically revokes every non-revoked session of the verified access-token subject and all unconsumed refresh tokens. Requires a live session; repeated calls with a revoked session return 401 SESSION_REVOKED.',
  })
  @ApiOkResponse({
    description: 'All sessions belonging to the authenticated user were revoked.',
    schema: { example: { success: true, data: { revokedSessions: 2 } } },
  })
  @ApiUnauthorizedResponse({
    description: 'The access token or its session is no longer active.',
    schema: {
      example: {
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'The session is no longer active.' },
      },
    },
  })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutAllResponse> {
    const revokedSessions = await this.logoutService.logoutAll(user.userId, user.sessionId);

    // The current session is included in the revoked set; removing the stale
    // browser credential is hygiene only and never authorizes the request.
    if (this.authCookieService.enabled) {
      this.authCookieService.clearRefreshToken(response);
    }

    return { revokedSessions };
  }

  private validationError(): BadRequestException {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Validation failed.',
    });
  }

  private invalidRefreshToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_REFRESH_TOKEN,
      message: 'The refresh token is invalid.',
    });
  }
}
