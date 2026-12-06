import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireVendorMembership } from './decorators/require-vendor-membership.decorator.js';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorListingService } from './vendor-listing.service.js';
import { CreateVendorListingDto } from './dto/create-vendor-listing.dto.js';
import { UpdateVendorListingStatusDto } from './dto/update-vendor-listing-status.dto.js';
import { VendorListingResponseDto } from './dto/vendor-listing-response.dto.js';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors/:vendorId/listings')
@UseGuards(VendorAuthorizationGuard)
@RequireVendorMembership()
export class VendorListingController {
  constructor(private readonly service: VendorListingService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a vendor listing for a variant' })
  @ApiCreatedResponse({ type: VendorListingResponseDto })
  async create(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Body() dto: CreateVendorListingDto,
  ): Promise<VendorListingResponseDto> {
    return this.service.create(vendorId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List vendor listings' })
  @ApiOkResponse({ type: VendorListingResponseDto, isArray: true })
  async list(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
  ): Promise<VendorListingResponseDto[]> {
    return this.service.findAll(vendorId);
  }

  @Get(':listingId')
  @ApiOperation({ summary: 'Retrieve one vendor listing' })
  @ApiOkResponse({ type: VendorListingResponseDto })
  async findOne(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
  ): Promise<VendorListingResponseDto> {
    return this.service.findOne(vendorId, listingId);
  }

  @Patch(':listingId/status')
  @ApiOperation({ summary: 'Update vendor listing status' })
  @ApiOkResponse({ type: VendorListingResponseDto })
  async updateStatus(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
    @Body() dto: UpdateVendorListingStatusDto,
  ): Promise<VendorListingResponseDto> {
    return this.service.updateStatus(vendorId, listingId, dto);
  }

  @Delete(':listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a vendor listing' })
  @ApiNoContentResponse()
  async remove(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
  ): Promise<void> {
    return this.service.remove(vendorId, listingId);
  }
}