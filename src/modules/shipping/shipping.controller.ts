import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireVendorMembership } from '../vendors/decorators/require-vendor-membership.decorator.js';
import { VendorAuthorizationGuard } from '../vendors/vendor-authorization.guard.js';
import { ShippingService } from './shipping.service.js';

import { CreateShipmentDto } from './dto/create-shipment.dto.js';
import { UpdateShipmentDto } from './dto/update-shipment.dto.js';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors/:vendorId/orders/:vendorOrderId/shipment')
@UseGuards(VendorAuthorizationGuard)
@RequireVendorMembership()
export class ShippingController {
  constructor(private readonly service: ShippingService) {}

  @Get()
  @ApiOperation({ summary: 'Get shipment' })
  async get(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('vendorOrderId', new ParseUUIDPipe({ version: 7 })) vendorOrderId: string,
  ): Promise<unknown> {
    return this.service.get(vendorId, vendorOrderId);
  }

  @Post()
  @ApiOperation({ summary: 'Create shipment' })
  async create(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('vendorOrderId', new ParseUUIDPipe({ version: 7 })) vendorOrderId: string,
    @Body() dto: CreateShipmentDto,
  ): Promise<unknown> {
    return this.service.create(vendorId, vendorOrderId, dto.carrier, dto.trackingNumber);
  }

  @Patch()
  @ApiOperation({ summary: 'Update shipment status' })
  async update(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('vendorOrderId', new ParseUUIDPipe({ version: 7 })) vendorOrderId: string,
    @Body() dto: UpdateShipmentDto,
  ): Promise<unknown> {
    return this.service.updateStatus(vendorId, vendorOrderId, dto.status, dto.carrier, dto.trackingNumber);
  }
}