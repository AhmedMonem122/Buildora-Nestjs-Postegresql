import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { FailClosedRateLimit } from '../../common/rate-limit/rate-limit.decorator.js';
import { AuthCookieService } from '../auth/auth-cookie.service.js';
import { AccountDeactivationService } from './account-deactivation.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { DeactivateUserDto } from './dto/deactivate-user.dto.js';
import type { UserProfileDto } from './dto/user-profile.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { PasswordChangeService } from './password-change.service.js';
import { UserService } from './user.service.js';

interface UserResponse {
  user: UserProfileDto;
}

interface MessageResponse {
  message: string;
}

interface DeactivationResponse {
  status: 'INACTIVE';
}

const PASSWORD_CHANGE_MESSAGE = 'Password changed successfully.';

/** §14: the four authenticated self-service account routes. */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly userService: UserService,
    private readonly passwordChangeService: PasswordChangeService,
    private readonly deactivationService: AccountDeactivationService,
    private readonly authCookieService: AuthCookieService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user profile' })
  @ApiOkResponse({ description: 'The current user profile.' })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserResponse> {
    return { user: await this.userService.getProfile(user.userId) };
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Update the authenticated user profile',
    description: 'Only firstName, lastName, phone, and avatarUrl may be changed.',
  })
  @ApiOkResponse({ description: 'The profile was updated.' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponse> {
    return { user: await this.userService.updateProfile(user.userId, dto) };
  }

  @FailClosedRateLimit()
  @Patch('me/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change the authenticated user password',
    description:
      'Verifies the current password, then revokes every session except the caller, which remains valid.',
  })
  @ApiOkResponse({
    description: 'The password was changed.',
    schema: { example: { success: true, data: { message: PASSWORD_CHANGE_MESSAGE } } },
  })
  @ApiUnauthorizedResponse({ description: 'The current password is invalid.' })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<MessageResponse> {
    await this.passwordChangeService.changePassword(user.userId, user.sessionId, dto);

    return { message: PASSWORD_CHANGE_MESSAGE };
  }

  @FailClosedRateLimit()
  @Delete('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Deactivate the authenticated user account',
    description:
      'Reversibly deactivates the same User row after verifying the current password. No data is deleted; valid credentials reactivate the account at login.',
  })
  @ApiOkResponse({
    description: 'The account was deactivated.',
    schema: { example: { success: true, data: { status: 'INACTIVE' } } },
  })
  @ApiConflictResponse({
    description: 'The user is the last active vendor owner or platform administrator.',
  })
  @ApiUnauthorizedResponse({ description: 'The current password is invalid.' })
  async deactivate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DeactivateUserDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DeactivationResponse> {
    await this.deactivationService.deactivate(user.userId, dto);

    if (this.authCookieService.enabled) {
      this.authCookieService.clearRefreshToken(response);
    }

    return { status: 'INACTIVE' };
  }
}
