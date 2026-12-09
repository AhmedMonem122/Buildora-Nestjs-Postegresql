import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireVendorPermission } from './decorators/require-vendor-permission.decorator.js';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorShippingRateService } from './vendor-shipping-rate.service.js';
import { UpsertVendorShippingRateDto } from './dto/upsert-vendor-shipping-rate.dto.js';
import { VendorShippingRateResponseDto } from './dto/vendor-shipping-rate-response.dto.js';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors/:vendorId/shipping-rates')
@UseGuards(VendorAuthorizationGuard)
export class VendorShippingRateController {
  constructor(private readonly service: VendorShippingRateService) {}

  @Get()
  @RequireVendorPermission('vendor.read')
  @ApiOperation({ summary: 'List vendor shipping rates' })
  @ApiOkResponse({ type: VendorShippingRateResponseDto, isArray: true })
  async list(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
  ): Promise<VendorShippingRateResponseDto[]> {
    return this.service.list(vendorId);
  }

  @Put(':currency')
  @RequireVendorPermission('vendor.update')
  @ApiOperation({ summary: 'Create or replace the shipping rate for a currency' })
  @ApiOkResponse({ type: VendorShippingRateResponseDto })
  async upsert(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('currency') currency: string,
    @Body() dto: UpsertVendorShippingRateDto,
  ): Promise<VendorShippingRateResponseDto> {
    return this.service.upsert(vendorId, currency, dto.fee);
  }

  @Delete(':currency')
  @RequireVendorPermission('vendor.update')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the shipping rate for a currency' })
  @ApiNoContentResponse()
  async remove(
    @Param('vendorId', new ParseUUIDPipe({ version: 7 })) vendorId: string,
    @Param('currency') currency: string,
  ): Promise<void> {
    return this.service.remove(vendorId, currency);
  }
}
