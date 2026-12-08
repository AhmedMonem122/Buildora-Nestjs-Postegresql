import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { Coupon } from '../../generated/prisma/client.js';
import { ConfigService } from '@nestjs/config';
import type { PaymentConfig } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PaymentsService } from '../payments/payments.service.js';

const COMMISSION_RATE = new Prisma.Decimal('0.1');

function toDecimal(value: number | string | Prisma.Decimal): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value;
  return new Prisma.Decimal(typeof value === 'number' ? value.toFixed(4) : value);
}

function minor(value: Prisma.Decimal | number | string): number {
  return new Prisma.Decimal(value).mul(100).round().toNumber();
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async checkout(userId: string, dto: { couponCode?: string; shippingFees?: { vendorId: string; amount: number }[] }): Promise<unknown> {
    return this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          items: {
            include: {
              listing: {
                include: {
                  inventory: true,
                  vendor: true,
                  variant: { include: { product: true } },
                },
              },
            },
          },
        },
      });

      if (!cart || cart.items.length === 0) {
        throw new BadRequestException('Cart is empty.');
      }

      const shippingMap = new Map((dto.shippingFees ?? []).map((e) => [e.vendorId, Number(e.amount)]));
      for (const amount of shippingMap.values()) {
        if (!Number.isFinite(amount) || amount < 0) {
          throw new BadRequestException('Shipping fee must be a non-negative number.');
        }
      }

      const byVendor = new Map<string, typeof cart.items>();
      for (const item of cart.items) {
        const listing = item.listing;
        if (listing.status !== 'ACTIVE') {
          throw new BadRequestException('A cart item is no longer available.');
        }
        if (listing.inventory) {
          const available = listing.inventory.quantity - listing.inventory.reserved;
          if (item.quantity > available) {
            throw new BadRequestException('Insufficient stock for a cart item.');
          }
        }
        const group = byVendor.get(listing.vendorId) ?? [];
        group.push(item);
        byVendor.set(listing.vendorId, group);
      }

      const vendorSubtotals = new Map<string, Prisma.Decimal>();
      for (const [vendorId, items] of byVendor) {
        const subtotal = items.reduce(
          (sum, item) => sum.plus(toDecimal(item.listing.price).times(item.quantity)),
          new Prisma.Decimal(0),
        );
        vendorSubtotals.set(vendorId, subtotal);
      }
      const totalEligible = [...vendorSubtotals.values()].reduce((a, b) => a.plus(b), new Prisma.Decimal(0));

      const currency = cart.items[0].listing.currency;
      for (const item of cart.items) {
        if (item.listing.currency !== currency) {
          throw new BadRequestException('Mixed currencies are not supported.');
        }
      }

      let coupon: Coupon | null = null;
      let discountTotal = new Prisma.Decimal(0);
      const allocations = new Map<string, Prisma.Decimal>();
      if (dto.couponCode) {
        coupon = await tx.coupon.findUnique({ where: { code: dto.couponCode } });
        if (!coupon || coupon.status !== 'ACTIVE') {
          throw new BadRequestException('Invalid coupon.');
        }
        const now = new Date();
        if (coupon.startsAt && coupon.startsAt > now) throw new BadRequestException('Coupon not yet active.');
        if (coupon.endsAt && coupon.endsAt < now) throw new BadRequestException('Coupon expired.');
        if (coupon.maxRedemptions != null && coupon.redemptionCount >= coupon.maxRedemptions) {
          throw new BadRequestException('Coupon redemption limit reached.');
        }
        const userRedemptions = await tx.couponRedemption.count({ where: { couponId: coupon.id, userId } });
        if (userRedemptions > 0) {
          throw new BadRequestException('Coupon already redeemed by this user.');
        }

        let discount: Prisma.Decimal;
        if (coupon.discountType === 'PERCENTAGE') {
          discount = totalEligible.times(new Prisma.Decimal(Number(coupon.discountValue))).dividedBy(100);
        } else {
          discount = toDecimal(coupon.discountValue);
        }
        if (discount.greaterThan(totalEligible)) {
          throw new BadRequestException('Coupon discount exceeds eligible amount.');
        }
        discountTotal = discount;

        const eligibleVendors = [...vendorSubtotals.entries()].filter(([, v]) => v.greaterThan(0));
        const totalMinor = minor(totalEligible);
        const discountMinor = minor(discount);
        const vendorMinor = new Map(eligibleVendors.map(([id, v]) => [id, minor(v)]));

        const floors = new Map<string, number>();
        const fractions = new Map<string, number>();
        let allocated = 0;
        for (const [id, subMinor] of vendorMinor) {
          const raw = (discountMinor * subMinor) / totalMinor;
          const floorVal = Math.floor(raw);
          floors.set(id, floorVal);
          fractions.set(id, raw - floorVal);
          allocated += floorVal;
        }
        let remainder = discountMinor - allocated;

        const orderIds = [...eligibleVendors]
          .sort((a, b) => {
            const fracDiff = (fractions.get(b[0]) ?? 0) - (fractions.get(a[0]) ?? 0);
            if (fracDiff !== 0) return fracDiff;
            return a[0] < b[0] ? -1 : 1;
          })
          .map(([id]) => id);

        let idx = 0;
        let guard = 0;
        while (remainder > 0 && guard < discountMinor + eligibleVendors.length + 10) {
          const id = orderIds[idx % orderIds.length];
          const current = floors.get(id) ?? 0;
          const subMinor = vendorMinor.get(id) ?? 0;
          if (current < subMinor) {
            floors.set(id, current + 1);
            remainder -= 1;
          }
          idx += 1;
          guard += 1;
        }

        for (const [id, val] of floors) {
          allocations.set(id, new Prisma.Decimal(val).dividedBy(100));
        }
      }

      const productSubtotal = totalEligible;
      const shippingTotal = [...byVendor.keys()].reduce(
        (s, v) => s.plus(toDecimal(shippingMap.get(v) ?? 0)),
        new Prisma.Decimal(0),
      );
      const total = productSubtotal.minus(discountTotal).plus(shippingTotal);

      const order = await tx.order.create({
        data: {
          userId,
          status: 'PENDING',
          currency,
          productSubtotal: toDecimal(productSubtotal),
          discountTotal: toDecimal(discountTotal),
          shippingTotal: toDecimal(shippingTotal),
          total: toDecimal(total),
          couponId: coupon?.id,
          couponCode: coupon?.code,
        },
      });

      for (const [vendorId, items] of byVendor) {
        const vendorSubtotal = vendorSubtotals.get(vendorId) ?? new Prisma.Decimal(0);
        const vendorDiscount = allocations.get(vendorId) ?? new Prisma.Decimal(0);
        const shippingFee = toDecimal(shippingMap.get(vendorId) ?? 0);
        const commissionBase = vendorSubtotal.minus(vendorDiscount);
        const commissionAmount = commissionBase.times(COMMISSION_RATE);
        const vendorPayout = commissionBase.minus(commissionAmount);
        const vendorTotal = vendorSubtotal.minus(vendorDiscount).plus(shippingFee);

        const vendorOrder = await tx.vendorOrder.create({
          data: {
            orderId: order.id,
            vendorId,
            status: 'PENDING',
            productSubtotal: toDecimal(vendorSubtotal),
            discountAmount: toDecimal(vendorDiscount),
            shippingFee: toDecimal(shippingFee),
            commissionRate: toDecimal(COMMISSION_RATE),
            commissionAmount: toDecimal(commissionAmount),
            vendorPayout: toDecimal(vendorPayout),
            total: toDecimal(vendorTotal),
          },
        });

        for (const item of items) {
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              vendorOrderId: vendorOrder.id,
              listingId: item.listingId,
              vendorId,
              productName: item.listing.variant?.product?.name ?? 'Product',
              quantity: item.quantity,
              unitPrice: item.listing.price,
              discountAmount: toDecimal(0),
              lineTotal: toDecimal(item.listing.price).times(item.quantity),
            },
          });
        }
      }

      for (const item of cart.items) {
        if (item.listing.inventory) {
          await tx.inventoryItem.update({
            where: { listingId: item.listingId },
            data: { reserved: { increment: item.quantity } },
          });
        }
      }

      if (coupon) {
        await tx.coupon.update({
          where: { id: coupon.id },
          data: { redemptionCount: { increment: 1 } },
        });
        await tx.couponRedemption.create({
          data: {
            couponId: coupon.id,
            orderId: order.id,
            userId,
            discountAmount: toDecimal(discountTotal),
          },
        });
      }

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      await tx.payment.create({
        data: {
          orderId: order.id,
          provider: this.configService.getOrThrow<PaymentConfig>('payment').provider,
          status: 'PENDING',
          amount: toDecimal(total),
          currency,
        },
      });

      return tx.order.findUnique({
        where: { id: order.id },
        include: { items: true, vendorOrders: true, payments: true },
      });
    });
  }

  async listOrders(userId: string): Promise<unknown> {
    return this.prisma.order.findMany({
      where: { userId },
      include: { items: true, vendorOrders: true, payments: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrder(userId: string, orderId: string): Promise<unknown> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, vendorOrders: { include: { shipment: true } }, payments: { include: { refunds: true } } },
    });
    if (!order) throw new NotFoundException('Order not found.');
    return order;
  }

  async cancelOrder(userId: string, orderId: string): Promise<unknown> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { vendorOrders: { include: { shipment: true } }, items: true, payments: true },
    });
    if (!order) throw new NotFoundException('Order not found.');
    if (order.status === 'CANCELLED') return order;
    if (order.status === 'COMPLETED') throw new BadRequestException('Completed orders cannot be cancelled.');

    const shipmentStarted = order.vendorOrders.some(
      (vo) => vo.shipment && (vo.shipment.status === 'SHIPPED' || vo.shipment.status === 'DELIVERED'),
    );
    if (shipmentStarted) {
      throw new BadRequestException('Cancellation is unavailable after shipment starts.');
    }

    const paidStripePayment = order.payments.find((p) => p.status === 'PAID' && p.provider === 'stripe');
    if (paidStripePayment) {
      if (!this.paymentsService) throw new BadRequestException('Payment service is unavailable.');
      await this.paymentsService.refund(userId, orderId, 'Order cancelled before shipment.');
      return this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: true, vendorOrders: true, payments: { include: { refunds: true } } },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      let refundReused = false;

      if (order.status === 'CONFIRMED') {
        const payment = order.payments.find((p) => p.status === 'PAID');
        if (payment) {
          const existingRefund = await tx.refund.findFirst({ where: { orderId } });
          if (existingRefund) {
            refundReused = true;
          } else {
            try {
              await tx.refund.create({
                data: {
                  paymentId: payment.id,
                  orderId,
                  amount: payment.amount,
                  status: 'SUCCEEDED',
                  reason: 'Order cancelled before shipment.',
                },
              });
            } catch (error) {
              if (error && (error as { code?: string }).code === 'P2002') {
                const latest = await tx.refund.findFirst({ where: { orderId } });
                if (!latest) throw error;
                refundReused = true;
              } else {
                throw error;
              }
            }
          }
          await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
        }
      } else {
        await tx.payment.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'FAILED' } });
      }

      await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
      await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CANCELLED' } });

      if (!refundReused) {
        for (const item of order.items) {
          const inv = await tx.inventoryItem.findUnique({ where: { listingId: item.listingId } });
          if (inv) {
            const next = Math.max(0, inv.reserved - item.quantity);
            await tx.inventoryItem.update({ where: { listingId: item.listingId }, data: { reserved: next } });
          }
        }
      }

      return tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, vendorOrders: true, payments: { include: { refunds: true } } },
      });
    });
  }
}