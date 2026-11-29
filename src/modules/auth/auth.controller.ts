import {
  BadRequestException,
  Body,
  Controller,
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
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  AUTH_LOGIN_RATE_LIMITS,
  AUTH_REFRESH_RATE_LIMITS,
  AUTH_REGISTER_RATE_LIMIT,
} from '../../common/constants/auth.constants.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  FailClosedRateLimit,
  RateLimit,
  RateLimitTargets,
} from '../../common/rate-limit/rate-limit.decorator.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { AuthService } from './auth.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { LoginUserDto } from './dto/login-user.dto.js';
import { PublicUserDto } from './dto/public-user.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';
import { readCookieValue } from './refresh-credential.js';
import {
  type RefreshResult,
  RefreshTokenService,
  TokenReuseDetectedException,
} from './refresh-token.service.js';

interface RegisterResponse {
  user: PublicUserDto;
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

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authCookieService: AuthCookieService,
    private readonly refreshTokenService: RefreshTokenService,
  ) {}

  @Public()
  @FailClosedRateLimit()
  @RateLimit(AUTH_REGISTER_RATE_LIMIT)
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
