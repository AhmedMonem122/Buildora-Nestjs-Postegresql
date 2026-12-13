import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { Coupon } from '../../generated/prisma/client.js';
import { ConfigService } from '@nestjs/config';
import type { PaymentConfig } from '../../config/configuration.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import {
  allocateDiscount,
  assertKnownCurrency,
  currencyExponent,
  fromMinorUnits,
  maxMinorUnits,
  percentageOfFloor,
  rateOfFloor,
  toMinorUnits,
} from '../../common/money/money.js';
import { normalizeCurrencyCode } from '../../common/money/iso-4217.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { releaseCouponRedemption } from '../coupons/coupon-redemption-release.js';

const COMMISSION_RATE = new Prisma.Decimal('0.1');

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async checkout(userId: string, dto: { couponCode?: string }): Promise<unknown> {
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

      const currencies = new Set(
        cart.items.map((item) => normalizeCurrencyCode(item.listing.currency)),
      );
      if (currencies.size > 1) {
        throw new BadRequestException('Mixed currencies are not supported.');
      }

      // Normalize the currency once so a lowercase listing code still matches
      // the uppercase shipping-rate records and produces canonical snapshots.
      // Unknown ISO codes are rejected here.
      const currency = assertKnownCurrency(cart.items[0].listing.currency);

      // Every financial value is converted to exact integer minor units for
      // this currency's ISO 4217 exponent. Values that need more precision, or
      // an unknown currency, are rejected instead of being rounded.
      const exponent = currencyExponent(currency);

      const vendorSubtotals = new Map<string, bigint>();
      for (const [vendorId, items] of byVendor) {
        let subtotal = 0n;
        for (const item of items) {
          const unitMinor = toMinorUnits(item.listing.price, exponent);
          if (unitMinor < 0n) {
            throw new BadRequestException('A listing price must not be negative.');
          }
          subtotal += unitMinor * BigInt(item.quantity);
        }
        if (subtotal > maxMinorUnits(exponent)) {
          throw new BadRequestException('A vendor order subtotal exceeds the supported range.');
        }
        vendorSubtotals.set(vendorId, subtotal);
      }
      const totalEligibleMinor = [...vendorSubtotals.values()].reduce((a, b) => a + b, 0n);

      // Shipping is vendor-defined. The server loads one fee per vendor and
      // currency; a missing rate rejects checkout and never defaults to zero.
      const vendorIds = [...byVendor.keys()];
      const rates = await tx.vendorShippingRate.findMany({
        where: { vendorId: { in: vendorIds }, currency },
      });
      const rateByVendor = new Map(rates.map((rate) => [rate.vendorId, rate]));

      const shippingByVendor = new Map<string, bigint>();
      let shippingTotalMinor = 0n;
      for (const vendorId of vendorIds) {
        const rate = rateByVendor.get(vendorId);
        if (!rate) {
          throw new BadRequestException({
            code: ERROR_CODES.VENDOR_SHIPPING_RATE_MISSING,
            message: `The vendor has no shipping rate for ${currency}.`,
          });
        }
        const feeMinor = toMinorUnits(rate.fee, exponent);
        if (feeMinor < 0n) {
          throw new BadRequestException('A vendor shipping fee must not be negative.');
        }
        shippingByVendor.set(vendorId, feeMinor);
        shippingTotalMinor += feeMinor;
      }

      let coupon: Coupon | null = null;
      let discountMinor = 0n;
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
        if (coupon.perUserLimit != null) {
          // Transaction-scoped advisory lock keyed by coupon and user. The
          // 64-bit key is a hash of the exact "<couponId>:<userId>" string, so
          // the same pair always serializes and unrelated pairs practically
          // never do. A hash collision only serializes two unrelated
          // checkouts; it cannot merge their limits, because each transaction
          // still counts its own user's active rows.
          await tx.$queryRaw`
            SELECT pg_advisory_xact_lock(hashtextextended(${`${coupon.id}:${userId}`}, 0))
          `;
          const activeUserRedemptions = await tx.couponRedemption.count({
            where: { couponId: coupon.id, userId, status: 'ACTIVE' },
          });
          if (activeUserRedemptions >= coupon.perUserLimit) {
            throw new BadRequestException('Coupon per-user redemption limit reached.');
          }
        }

        discountMinor =
          coupon.discountType === 'PERCENTAGE'
            ? percentageOfFloor(totalEligibleMinor, coupon.discountValue)
            : toMinorUnits(coupon.discountValue, exponent);

        if (discountMinor < 0n) {
          throw new BadRequestException('A coupon discount must not be negative.');
        }
        if (discountMinor > totalEligibleMinor) {
          throw new BadRequestException('Coupon discount exceeds eligible amount.');
        }
      }

      // Reserve stock with one conditional atomic update per listing. The
      // update succeeds only when the row still has enough free stock, so two
      // concurrent checkouts cannot both reserve the same units. Rows are
      // processed in listing-id order to keep lock order stable.
      const reservations = [...cart.items].sort((a, b) =>
        a.listingId < b.listingId ? -1 : a.listingId > b.listingId ? 1 : 0,
      );
      for (const item of reservations) {
        if (!item.listing.inventory) {
          continue;
        }
        const reserved = await tx.$executeRaw`
          UPDATE inventory_items
          SET reserved = reserved + ${item.quantity}, updated_at = NOW()
          WHERE listing_id = ${item.listingId}::uuid
            AND quantity - reserved >= ${item.quantity}
        `;
        if (reserved === 0) {
          throw new BadRequestException('Insufficient stock for a cart item.');
        }
      }

      // The parent order is created first so VendorOrders can reference it.
      // Discount fields are finalized after VendorOrder identifiers exist,
      // because the allocation tie-break uses the stable VendorOrder id.
      const order = await tx.order.create({
        data: {
          userId,
          status: 'PENDING',
          currency,
          productSubtotal: fromMinorUnits(totalEligibleMinor, exponent),
          discountTotal: fromMinorUnits(0n, exponent),
          shippingTotal: fromMinorUnits(shippingTotalMinor, exponent),
          total: fromMinorUnits(totalEligibleMinor + shippingTotalMinor, exponent),
          couponId: coupon?.id,
          couponCode: coupon?.code,
        },
      });

      const createdVendorOrders: {
        id: string;
        items: (typeof cart.items)[number][];
        subtotalMinor: bigint;
        shippingMinor: bigint;
      }[] = [];

      for (const [vendorId, items] of byVendor) {
        const subtotal = vendorSubtotals.get(vendorId) ?? 0n;
        const shippingFee = shippingByVendor.get(vendorId) ?? 0n;

        const vendorOrder = await tx.vendorOrder.create({
          data: {
            orderId: order.id,
            vendorId,
            status: 'PENDING',
            currency,
            productSubtotal: fromMinorUnits(subtotal, exponent),
            discountAmount: fromMinorUnits(0n, exponent),
            shippingFee: fromMinorUnits(shippingFee, exponent),
            commissionRate: COMMISSION_RATE,
            commissionAmount: fromMinorUnits(0n, exponent),
            vendorPayout: fromMinorUnits(subtotal, exponent),
            total: fromMinorUnits(subtotal + shippingFee, exponent),
          },
        });

        createdVendorOrders.push({
          id: vendorOrder.id,
          items,
          subtotalMinor: subtotal,
          shippingMinor: shippingFee,
        });
      }

      const allocations = allocateDiscount(
        discountMinor,
        createdVendorOrders.map((vendorOrder) => ({
          vendorOrderId: vendorOrder.id,
          subtotalMinor: vendorOrder.subtotalMinor,
        })),
      );

      let allocatedDiscountMinor = 0n;
      let sumVendorTotalsMinor = 0n;

      for (const vendorOrder of createdVendorOrders) {
        const discount = allocations.get(vendorOrder.id) ?? 0n;
        const commissionBase = vendorOrder.subtotalMinor - discount;
        const commission = rateOfFloor(commissionBase, COMMISSION_RATE);
        const payout = commissionBase - commission;
        const vendorTotal = commissionBase + vendorOrder.shippingMinor;

        await tx.vendorOrder.update({
          where: { id: vendorOrder.id },
          data: {
            discountAmount: fromMinorUnits(discount, exponent),
            commissionAmount: fromMinorUnits(commission, exponent),
            vendorPayout: fromMinorUnits(payout, exponent),
            total: fromMinorUnits(vendorTotal, exponent),
          },
        });

        allocatedDiscountMinor += discount;
        sumVendorTotalsMinor += vendorTotal;

        for (const item of vendorOrder.items) {
          const unitMinor = toMinorUnits(item.listing.price, exponent);
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              vendorOrderId: vendorOrder.id,
              listingId: item.listingId,
              vendorId: item.listing.vendorId,
              productName: item.listing.variant?.product?.name ?? 'Product',
              quantity: item.quantity,
              unitPrice: item.listing.price,
              discountAmount: fromMinorUnits(0n, exponent),
              lineTotal: fromMinorUnits(unitMinor * BigInt(item.quantity), exponent),
            },
          });
        }
      }

      const orderTotalMinor = totalEligibleMinor - discountMinor + shippingTotalMinor;

      if (allocatedDiscountMinor !== discountMinor || sumVendorTotalsMinor !== orderTotalMinor) {
        throw new InternalServerErrorException('Order totals did not reconcile.');
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          discountTotal: fromMinorUnits(discountMinor, exponent),
          shippingTotal: fromMinorUnits(shippingTotalMinor, exponent),
          total: fromMinorUnits(orderTotalMinor, exponent),
        },
      });

      if (coupon) {
        // Atomic conditional claim: the row is incremented only while the
        // global limit is still free. A concurrent checkout blocks on the row
        // lock and then re-evaluates the condition, so the limit cannot be
        // exceeded. The surrounding transaction rolls the claim back if any
        // later step, including the redemption insert, fails.
        const claimed = await tx.$executeRaw`
          UPDATE coupons
          SET redemption_count = redemption_count + 1, updated_at = NOW()
          WHERE id = ${coupon.id}::uuid
            AND (max_redemptions IS NULL OR redemption_count < max_redemptions)
        `;
        if (claimed === 0) {
          throw new BadRequestException('Coupon redemption limit reached.');
        }
        try {
          await tx.couponRedemption.create({
            data: {
              couponId: coupon.id,
              orderId: order.id,
              userId,
              discountAmount: fromMinorUnits(discountMinor, exponent),
            },
          });
        } catch (error) {
          // The (coupon, order) unique constraint guarantees one redemption
          // record per order. A collision means this order was already
          // redeemed, so the checkout fails instead of double-counting.
          if (error && (error as { code?: string }).code === 'P2002') {
            throw new BadRequestException('Coupon redemption already recorded for this order.');
          }
          throw error;
        }
      }

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

      await tx.payment.create({
        data: {
          orderId: order.id,
          provider: this.configService.getOrThrow<PaymentConfig>('payment').provider,
          status: 'PENDING',
          amount: fromMinorUnits(orderTotalMinor, exponent),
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

  private loadCancelledOrder(orderId: string): Promise<unknown> {
    return this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, vendorOrders: true, payments: { include: { refunds: true } } },
    });
  }

  private shipmentStarted(
    vendorOrders: { shipment?: { status: string } | null }[],
  ): boolean {
    return vendorOrders.some(
      (vo) => vo.shipment && (vo.shipment.status === 'SHIPPED' || vo.shipment.status === 'DELIVERED'),
    );
  }

  async cancelOrder(userId: string, orderId: string): Promise<unknown> {
    // Preflight only. It rejects requests that cannot succeed, but it never
    // decides the state transition: that decision is made again under a row
    // lock inside the transaction below.
    const preflight = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: {
        vendorOrders: { include: { shipment: true } },
        payments: { include: { attempts: true } },
      },
    });
    if (!preflight) throw new NotFoundException('Order not found.');
    if (preflight.status === 'CANCELLED') return this.loadCancelledOrder(orderId);
    if (preflight.status === 'COMPLETED') {
      throw new BadRequestException('Completed orders cannot be cancelled.');
    }
    if (this.shipmentStarted(preflight.vendorOrders)) {
      throw new BadRequestException('Cancellation is unavailable after shipment starts.');
    }

    const paidStripePayment = preflight.payments.find(
      (p) => p.status === 'PAID' && p.provider === 'stripe',
    );
    if (paidStripePayment) {
      if (!this.paymentsService) throw new BadRequestException('Payment service is unavailable.');
      await this.paymentsService.refund(userId, orderId, 'Order cancelled before shipment.');
      return this.loadCancelledOrder(orderId);
    }

    // A Stripe PaymentIntent can still succeed until Stripe itself confirms the
    // cancellation. The provider call happens before the transaction because it
    // cannot be held inside one. Only a confirmed `canceled` state allows the
    // coupon usage to be released later.
    const stripePayments = preflight.payments.filter(
      (p) => p.provider === 'stripe' && p.status !== 'REFUNDED',
    );
    const stripePayment =
      stripePayments.find((p) => p.providerPaymentId) ?? stripePayments[0];
    let providerPaymentId = stripePayment?.providerPaymentId ?? null;
    if (stripePayment && !providerPaymentId) {
      const initiationPending = (stripePayment.attempts ?? []).some(
        (a) => a.status === 'PENDING',
      );
      if (initiationPending) {
        if (!this.paymentsService) throw new BadRequestException('Payment service is unavailable.');
        // A payment initiation may be unresolved, for example after a crash
        // between the Stripe call and the local write. Stripe uses one stable
        // idempotency key per payment, so this returns the very intent that
        // initiation created, or creates the one that never reached Stripe.
        // Either way the intent is cancelled below and never exposed.
        try {
          providerPaymentId =
            await this.paymentsService.resolvePendingPaymentIntent(stripePayment.id);
        } catch {
          throw new ServiceUnavailableException({
            code: ERROR_CODES.PAYMENT_CANCELLATION_UNCONFIRMED,
            message:
              'An unresolved payment initiation could not be recovered. The order was not cancelled and coupon usage was not released; retry later.',
          });
        }
      }
    }

    let confirmedCancelId: string | null = null;
    if (providerPaymentId) {
      if (!this.paymentsService) throw new BadRequestException('Payment service is unavailable.');
      const result = (await this.paymentsService.cancelPaymentIntent(
        providerPaymentId,
      )) as { outcome: 'canceled' | 'succeeded' | 'uncertain'; status?: string };

      if (result.outcome === 'succeeded') {
        // The money was taken. Do not cancel and do not release the coupon; a
        // retry takes the approved full-refund path.
        throw new ConflictException({
          code: ERROR_CODES.ORDER_PAYMENT_ALREADY_SUCCEEDED,
          message:
            'The payment already succeeded. The order was not cancelled and coupon usage was not released; retry to start the full refund.',
        });
      }
      if (result.outcome !== 'canceled') {
        // Processing, captured, or unknown: the payment may still succeed.
        throw new ServiceUnavailableException({
          code: ERROR_CODES.PAYMENT_CANCELLATION_UNCONFIRMED,
          message:
            'The payment could not be confirmed as cancelled. The order was not cancelled and coupon usage was not released; retry later.',
        });
      }
      confirmedCancelId = providerPaymentId;
    }

    return this.prisma.$transaction(async (tx) => {
      // Serialize concurrent cancellation attempts for this order. The lock
      // makes the re-read below authoritative for this order row.
      const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM orders WHERE id = ${orderId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Order not found.');

      const order = await tx.order.findFirst({
        where: { id: orderId, userId },
        include: {
          vendorOrders: { include: { shipment: true } },
          items: true,
          payments: { include: { attempts: true } },
        },
      });
      if (!order) throw new NotFoundException('Order not found.');

      if (order.status === 'CANCELLED') return this.loadCancelledOrder(orderId);
      if (order.status === 'COMPLETED') {
        throw new BadRequestException('Completed orders cannot be cancelled.');
      }
      if (this.shipmentStarted(order.vendorOrders)) {
        throw new BadRequestException('Cancellation is unavailable after shipment starts.');
      }

      if (order.payments.some((p) => p.status === 'PAID' && p.provider === 'stripe')) {
        throw new ConflictException({
          code: ERROR_CODES.ORDER_STATE_CHANGED,
          message:
            'The payment succeeded while the cancellation started. The order was not cancelled; retry to start the full refund.',
        });
      }

      // Never release coupon usage while a payment initiation is unresolved or
      // while an intent exists that this cancellation did not confirm as
      // cancelled. The transaction rolls back and the caller retries.
      const pendingInitiation = await tx.paymentAttempt.findFirst({
        where: { orderId, status: 'PENDING' },
      });
      const unconfirmedIntent = order.payments.some(
        (p) =>
          p.provider === 'stripe' &&
          p.status !== 'REFUNDED' &&
          p.providerPaymentId !== null &&
          p.providerPaymentId !== confirmedCancelId,
      );
      if (pendingInitiation || unconfirmedIntent) {
        throw new ServiceUnavailableException({
          code: ERROR_CODES.PAYMENT_CANCELLATION_UNCONFIRMED,
          message:
            'A payment initiation is unresolved. The order was not cancelled and coupon usage was not released; retry later.',
        });
      }

      let refundReused = false;
      // Assigned on every branch below before it is read.
      let usageReleaseAllowed: boolean;
      const paidPayment = order.payments.find((p) => p.status === 'PAID');

      if (paidPayment) {
        // Only the deterministic mock provider reaches this branch: a paid
        // Stripe payment was refunded before the transaction started.
        const existingRefund = await tx.refund.findFirst({ where: { orderId } });
        if (existingRefund) {
          refundReused = true;
          usageReleaseAllowed = existingRefund.status === 'SUCCEEDED';
        } else {
          try {
            await tx.refund.create({
              data: {
                paymentId: paidPayment.id,
                orderId,
                amount: paidPayment.amount,
                status: 'SUCCEEDED',
                reason: 'Order cancelled before shipment.',
              },
            });
            usageReleaseAllowed = true;
          } catch (error) {
            if (error && (error as { code?: string }).code === 'P2002') {
              const latest = await tx.refund.findFirst({ where: { orderId } });
              if (!latest) throw error;
              refundReused = true;
              usageReleaseAllowed = latest.status === 'SUCCEEDED';
            } else {
              throw error;
            }
          }
        }
        await tx.payment.updateMany({
          where: { id: paidPayment.id, status: 'PAID' },
          data: { status: 'REFUNDED' },
        });
      } else {
        // No paid payment in the locked snapshot. Stop the pending payment with
        // a conditional update, then prove that no payment is paid before the
        // coupon usage is released.
        await tx.payment.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'FAILED' } });
        const stillPaid = await tx.payment.count({ where: { orderId, status: 'PAID' } });
        if (stillPaid > 0) {
          throw new ConflictException({
            code: ERROR_CODES.ORDER_STATE_CHANGED,
            message:
              'The payment succeeded while the cancellation ran. The order was not cancelled; retry to start the full refund.',
          });
        }
        // Cancelled before payment: the coupon usage is released now.
        usageReleaseAllowed = true;
      }

      // Conditional transition: it fails if the order changed while this
      // request was waiting for the lock or the provider.
      const cancelled = await tx.order.updateMany({
        where: { id: orderId, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'CANCELLED' },
      });
      if (cancelled.count === 0) {
        const latest = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
        if (latest?.status === 'CANCELLED') return this.loadCancelledOrder(orderId);
        throw new ConflictException({
          code: ERROR_CODES.ORDER_STATE_CHANGED,
          message: 'The order state changed during cancellation. It was not cancelled; retry.',
        });
      }

      await tx.vendorOrder.updateMany({
        where: { orderId, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'CANCELLED' },
      });

      // Reached only when the transaction proved payment cannot follow.
      if (usageReleaseAllowed) {
        await releaseCouponRedemption(tx, orderId);
      }

      if (!refundReused) {
        for (const item of order.items) {
          const inv = await tx.inventoryItem.findUnique({ where: { listingId: item.listingId } });
          if (inv) {
            const next = Math.max(0, inv.reserved - item.quantity);
            await tx.inventoryItem.update({ where: { listingId: item.listingId }, data: { reserved: next } });
          }
        }
      }

      return this.loadCancelledOrder(orderId);
    });
  }
}
