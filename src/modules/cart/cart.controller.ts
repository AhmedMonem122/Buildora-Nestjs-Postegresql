import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { CartService } from './cart.service.js';
import { AddCartItemDto } from './dto/add-cart-item.dto.js';
import { UpdateCartItemDto } from './dto/update-cart-item.dto.js';

@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly service: CartService) {}

  @Get()
  @ApiOperation({ summary: 'Get current user cart' })
  async get(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.service.getCart(user.userId);
  }

  @Post('items')
  @ApiOperation({ summary: 'Add item to cart' })
  async add(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddCartItemDto): Promise<unknown> {
    return this.service.addItem(user.userId, dto.listingId, dto.quantity);
  }

  @Patch('items/:itemId')
  @ApiOperation({ summary: 'Update cart item quantity' })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe({ version: 7 })) itemId: string,
    @Body() dto: UpdateCartItemDto,
  ): Promise<unknown> {
    return this.service.updateItem(user.userId, itemId, dto.quantity);
  }

  @Delete('items/:itemId')
  @ApiOperation({ summary: 'Remove cart item' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('itemId', new ParseUUIDPipe({ version: 7 })) itemId: string,
  ): Promise<unknown> {
    return this.service.removeItem(user.userId, itemId);
  }

  @Delete()
  @ApiOperation({ summary: 'Clear cart' })
  async clear(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.service.clear(user.userId);
  }
}