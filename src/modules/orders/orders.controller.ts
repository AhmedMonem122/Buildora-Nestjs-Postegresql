import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { OrdersService } from './orders.service.js';
import { CheckoutDto } from './dto/checkout.dto.js';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post('checkout')
  @ApiOperation({ summary: 'Checkout current cart' })
  async checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto): Promise<unknown> {
    return this.service.checkout(user.userId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List current user orders' })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.service.listOrders(user.userId);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel an order' })
  async cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.cancelOrder(user.userId, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order' })
  async get(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: 7 })) id: string): Promise<unknown> {
    return this.service.getOrder(user.userId, id);
  }
}