import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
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
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { VENDOR_CREATE_RATE_LIMITS } from '../../common/constants/vendor.constants.js';
import {
  FailClosedRateLimit,
  RateLimitTargets,
} from '../../common/rate-limit/rate-limit.decorator.js';
import { CreateVendorDto } from './dto/create-vendor.dto.js';
import { VendorMembershipSummaryDto } from './dto/vendor-membership-summary.dto.js';
import { VendorResponseDto } from './dto/vendor-response.dto.js';
import { VendorsService } from './vendors.service.js';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors')
export class VendorsController {
  constructor(private readonly vendorsService: VendorsService) {}

  @Get('mine')
  @ApiOperation({
    summary: 'List vendors the authenticated user is an active member of',
    description:
      'Returns every vendor organization with an ACTIVE membership for the caller, including their vendor role keys.',
  })
  @ApiOkResponse({ type: VendorMembershipSummaryDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'The access token or session is invalid.' })
  async mine(@CurrentUser() user: AuthenticatedUser): Promise<VendorMembershipSummaryDto[]> {
    return this.vendorsService.listMine(user.userId);
  }

  @RateLimitTargets(VENDOR_CREATE_RATE_LIMITS)
  @FailClosedRateLimit()
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a vendor and become its initial owner',
    description:
      'Creates the vendor, its single OWNER role, an ACTIVE owner membership, and the role assignment atomically.',
  })
  @ApiCreatedResponse({ type: VendorResponseDto })
  @ApiBadRequestResponse({ description: 'The request body failed validation.' })
  @ApiUnauthorizedResponse({ description: 'The access token or session is invalid.' })
  @ApiForbiddenResponse({
    description: 'Email verification is required or the account is suspended.',
  })
  @ApiConflictResponse({
    description: 'The account is ineligible or a unique constraint conflicted.',
  })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateVendorDto,
  ): Promise<VendorResponseDto> {
    return this.vendorsService.create(user.userId, dto);
  }
}
