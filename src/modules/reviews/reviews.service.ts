import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, orderItemId: string, rating: number, comment?: string): Promise<unknown> {
    const item = await this.prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: { order: true, review: true },
    });
    if (!item || item.order.userId !== userId) {
      throw new NotFoundException('Order item not found.');
    }
    if (item.order.status !== 'COMPLETED') {
      throw new BadRequestException('Reviews require a completed order.');
    }
    if (item.review) {
      throw new BadRequestException('Review already exists for this item.');
    }
    if (rating < 1 || rating > 5) {
      throw new BadRequestException('Rating must be between 1 and 5.');
    }
    return this.prisma.review.create({
      data: { userId, orderItemId, rating, comment },
    });
  }

  async listByUser(userId: string): Promise<unknown> {
    return this.prisma.review.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }
}