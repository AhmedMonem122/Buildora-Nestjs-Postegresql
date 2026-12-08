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
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequireVendorMembership } from '../vendors/decorators/require-vendor-membership.decorator.js';
import { VendorAuthorizationGuard } from '../vendors/vendor-authorization.guard.js';
import { InventoryService } from './inventory.service.js';
import { SetInventoryDto } from './dto/set-inventory.dto.js';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto.js';
import { InventoryResponseDto } from './dto/inventory-response.dto.js';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('vendors/:vendorId/listings/:listingId/inventory')
@UseGuards(VendorAuthorizationGuard)
@RequireVendorMembership()
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get()
  @ApiOperation({ summary: 'Get inventory for a listing' })
  @ApiOkResponse({ type: InventoryResponseDto })
  @ApiBadRequestResponse({ description: 'The route parameters failed validation.' })
  @ApiUnauthorizedResponse({ description: 'The access token or session is invalid.' })
  @ApiForbiddenResponse({ description: 'The user is not an active member of the vendor.' })
  @ApiNotFoundResponse({ description: 'The vendor listing or inventory item was not found.' })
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
  @ApiBadRequestResponse({ description: 'The request body or route parameters failed validation.' })
  @ApiUnauthorizedResponse({ description: 'The access token or session is invalid.' })
  @ApiForbiddenResponse({ description: 'The user is not an active member of the vendor.' })
  @ApiNotFoundResponse({ description: 'The vendor listing was not found.' })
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
  @ApiBadRequestResponse({ description: 'The request body or route parameters failed validation.' })
  @ApiUnauthorizedResponse({ description: 'The access token or session is invalid.' })
  @ApiForbiddenResponse({ description: 'The user is not an active member of the vendor.' })
  @ApiNotFoundResponse({ description: 'The vendor listing was not found.' })
  async adjust(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('listingId', new ParseUUIDPipe({ version: 7 })) listingId: string,
    @Body() dto: AdjustInventoryDto,
  ): Promise<InventoryResponseDto> {
    return this.service.adjust(vendorId, listingId, dto);
  }
}