import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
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
  AUTH_REGISTER_RATE_LIMIT,
} from '../../common/constants/auth.constants.js';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  FailClosedRateLimit,
  RateLimit,
  RateLimitTargets,
} from '../../common/rate-limit/rate-limit.decorator.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { AuthService } from './auth.service.js';
import { LoginUserDto } from './dto/login-user.dto.js';
import { PublicUserDto } from './dto/public-user.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';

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

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authCookieService: AuthCookieService,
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
}
