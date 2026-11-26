import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AUTH_REGISTER_RATE_LIMIT } from '../../common/constants/auth.constants.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator.js';
import { AuthService } from './auth.service.js';
import { PublicUserDto } from './dto/public-user.dto.js';
import { RegisterUserDto } from './dto/register-user.dto.js';

interface RegisterResponse {
  user: PublicUserDto;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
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
}
