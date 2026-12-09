import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlatformAuthorizationGuard } from '../../common/auth/platform-authorization.guard.js';
import { RequirePlatformPermission } from '../../common/decorators/require-platform-permission.decorator.js';
import { CouponsService } from './coupons.service.js';
import { CreateCouponDto } from './dto/create-coupon.dto.js';

@ApiTags('Coupons')
@ApiBearerAuth()
@Controller('coupons')
@UseGuards(PlatformAuthorizationGuard)
export class CouponsController {
  constructor(private readonly service: CouponsService) {}

  @Get()
  @RequirePlatformPermission('platform.admin.view')
  @ApiOperation({ summary: 'List coupons (admin view)' })
  async list(): Promise<unknown> {
    return this.service.list();
  }

  @Post()
  @RequirePlatformPermission('platform.admin.manage')
  @ApiOperation({ summary: 'Create coupon (admin manage)' })
  async create(@Body() dto: CreateCouponDto): Promise<unknown> {
    return this.service.create({
      code: dto.code,
      discountType: dto.discountType,
      discountValue: dto.discountValue,
      maxRedemptions: dto.maxRedemptions,
      perUserLimit: dto.perUserLimit,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined,
    });
  }

  @Patch(':id/deactivate')
  @RequirePlatformPermission('platform.admin.manage')
  @ApiOperation({ summary: 'Deactivate coupon' })
  async deactivate(@Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.deactivate(id);
  }
}