import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<unknown> {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async create(data: {
    code: string;
    discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
    discountValue: number;
    maxRedemptions?: number;
    perUserLimit?: number;
    startsAt?: Date;
    endsAt?: Date;
  }): Promise<unknown> {
    return this.prisma.coupon.create({
      data: {
        code: data.code,
        discountType: data.discountType,
        discountValue: data.discountValue,
        maxRedemptions: data.maxRedemptions,
        perUserLimit: data.perUserLimit,
        startsAt: data.startsAt,
        endsAt: data.endsAt,
        status: 'ACTIVE',
      },
    });
  }

  async update(id: string, data: Partial<{ discountValue: number; maxRedemptions: number; perUserLimit: number; endsAt: Date; status: 'ACTIVE' | 'INACTIVE' }>): Promise<unknown> {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Coupon not found.');
    return this.prisma.coupon.update({ where: { id }, data: data as never });
  }

  async deactivate(id: string): Promise<unknown> {
    return this.update(id, { status: 'INACTIVE' });
  }
}