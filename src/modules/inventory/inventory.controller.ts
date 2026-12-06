import {
  Body,
  Controller,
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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireVendorMembership } from '../vendors/decorators/require-vendor-membership.decorator.js';
import { VendorAuthorizationGuard } from '../vendors/vendor-authorization.guard.js';
import { InventoryService } from './inventory.service.js';
import { SetInventoryDto } from './dto/set-inventory.dto.js';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto.js';
import { InventoryResponseDto } from './dto/inventory-response.dto.js';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors/:vendorId/listings/:listingId/inventory')
@UseGuards(VendorAuthorizationGuard)
@RequireVendorMembership()
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get()
  @ApiOperation({ summary: 'Get inventory for a listing' })
  @ApiOkResponse({ type: InventoryResponseDto })
  async get(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
  ): Promise<InventoryResponseDto> {
    return this.service.get(vendorId, listingId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Set inventory quantity for a listing' })
  @ApiCreatedResponse({ type: InventoryResponseDto })
  async set(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
    @Body() dto: SetInventoryDto,
  ): Promise<InventoryResponseDto> {
    return this.service.set(vendorId, listingId, dto);
  }

  @Patch('adjust')
  @ApiOperation({ summary: 'Adjust inventory quantity by delta' })
  @ApiOkResponse({ type: InventoryResponseDto })
  async adjust(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
    @Body() dto: AdjustInventoryDto,
  ): Promise<InventoryResponseDto> {
    return this.service.adjust(vendorId, listingId, dto);
  }
}