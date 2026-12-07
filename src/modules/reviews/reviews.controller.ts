import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { ReviewsService } from './reviews.service.js';

import { CreateReviewDto } from './dto/create-review.dto.js';
@ApiTags('Reviews')
@ApiBearerAuth()
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly service: ReviewsService) {}

  @Post('items/:orderItemId')
  @ApiOperation({ summary: 'Create review for an order item' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderItemId', new ParseUUIDPipe({ version: 7 })) orderItemId: string,
    @Body() dto: CreateReviewDto,
  ): Promise<unknown> {
    return this.service.create(user.userId, orderItemId, dto.rating, dto.comment);
  }

  @Get()
  @ApiOperation({ summary: 'List current user reviews' })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<unknown> {
    return this.service.listByUser(user.userId);
  }
}