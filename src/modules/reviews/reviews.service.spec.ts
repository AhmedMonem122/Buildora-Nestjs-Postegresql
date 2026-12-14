import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReviewsService } from './reviews.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ITEM_ID = '22222222-2222-4222-8222-222222222222';

function makeItem(overrides: Record<string, unknown> = {}): any {
  return {
    id: ORDER_ITEM_ID,
    order: { id: 'order-1', userId: USER_ID, status: 'COMPLETED' },
    review: null,
    ...overrides,
  };
}

function makePrisma(item: any): any {
  return {
    orderItem: { findUnique: vi.fn().mockResolvedValue(item) },
    review: { create: vi.fn().mockResolvedValue({ id: 'review-1', ...item, userId: USER_ID }) },
  };
}

function serviceFor(prisma: any): ReviewsService {
  return new ReviewsService(prisma);
}

describe('ReviewsService', () => {
  let prisma: any;
  let service: ReviewsService;

  beforeEach(() => {
    const p = makePrisma(makeItem());
    prisma = p;
    service = serviceFor(prisma);
  });

  it('creates a review for a completed order item owned by the user', async () => {
    const created = {
      id: 'review-1',
      userId: USER_ID,
      orderItemId: ORDER_ITEM_ID,
      rating: 5,
      comment: 'Great product.',
    };
    prisma.review.create.mockResolvedValueOnce(created);
    const result = (await service.create(USER_ID, ORDER_ITEM_ID, 5, 'Great product.')) as {
      rating: number;
    };
    expect(result.rating).toBe(5);
    expect(prisma.review.create).toHaveBeenCalledWith({
      data: { userId: USER_ID, orderItemId: ORDER_ITEM_ID, rating: 5, comment: 'Great product.' },
    });
  });

  it('rejects an order item that does not exist', async () => {
    prisma.orderItem.findUnique.mockResolvedValueOnce(null);
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 5)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects a review for an order item owned by another user', async () => {
    prisma.orderItem.findUnique.mockResolvedValueOnce(
      makeItem({ order: { id: 'order-1', userId: 'other-user', status: 'COMPLETED' } }),
    );
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 5)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an order that is not completed', async () => {
    prisma.orderItem.findUnique.mockResolvedValueOnce(
      makeItem({ order: { id: 'order-1', userId: USER_ID, status: 'PENDING' } }),
    );
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a duplicate review for the same item', async () => {
    prisma.orderItem.findUnique.mockResolvedValueOnce(
      makeItem({ review: { id: 'existing-review' } }),
    );
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a rating below 1', async () => {
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 0)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a rating above 5', async () => {
    await expect(service.create(USER_ID, ORDER_ITEM_ID, 6)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('lists reviews for the current user', async () => {
    prisma.review = { findMany: vi.fn().mockResolvedValue([{ id: 'review-1', userId: USER_ID }]) };
    const result = await service.listByUser(USER_ID);
    expect(result).toHaveLength(1);
    expect(prisma.review.findMany).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      orderBy: { createdAt: 'desc' },
    });
  });
});
