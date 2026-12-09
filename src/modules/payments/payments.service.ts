import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  Inject,
} from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PaymentProvider } from '../../infrastructure/payments/payment-provider.js';
import { PAYMENT_PROVIDER } from '../../infrastructure/payments/payment-provider.js';
import type Stripe from 'stripe';
import { stripeAmount } from '../../infrastructure/payments/stripe-currency.js';
import { releaseCouponRedemption } from '../coupons/coupon-redemption-release.js';

/**
 * Compares a provider-reported integer minor amount with the expected amount.
 * The expected value is a bigint so no floating-point arithmetic is involved.
 */
function providerAmountMatches(amount: number, expectedMinor: bigint): boolean {
  return Number.isSafeInteger(amount) && amount >= 0 && BigInt(amount) === expectedMinor;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async capture(userId: string, orderId: string, idempotencyKey?: string): Promise<unknown> {
    return this.prisma.$transaction(async (tx) => {
      if (idempotencyKey) {
        const existingAttempt = await tx.paymentAttempt.findUnique({
          where: { idempotencyKey },
        });
        if (existingAttempt) {
          const payment = await tx.payment.findUnique({
            where: { id: existingAttempt.paymentId },
          });
          if (payment) {
            if (payment.provider === 'stripe' && payment.providerPaymentId) {
              const intent = await this.provider.retrievePaymentIntent(payment.providerPaymentId);
              return { payment, clientSecret: intent.clientSecret };
            }
            return payment;
          }
        }
      }

      const order = await tx.order.findFirst({ where: { id: orderId, userId } });
      if (!order) throw new NotFoundException('Order not found.');
      if (order.status !== 'PENDING') {
        throw new BadRequestException('Order is not payable.');
      }
      const payment = await tx.payment.findFirst({ where: { orderId, status: 'PENDING' } });
      if (!payment) {
        const alreadyPaid = await tx.payment.findFirst({ where: { orderId, status: 'PAID' } });
        if (alreadyPaid) return alreadyPaid;
        throw new NotFoundException('Pending payment not found.');
      }

      const attempt = await tx.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          orderId,
          provider: payment.provider,
          status: 'PENDING',
          amount: payment.amount,
          currency: payment.currency,
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      try {
        if (payment.provider === 'stripe') {
          const intent = payment.providerPaymentId
            ? await this.provider.retrievePaymentIntent(payment.providerPaymentId)
            : await this.provider.createPaymentIntent({
                orderId,
                paymentId: payment.id,
                amount: payment.amount,
                currency: payment.currency,
              });

          const updated = await tx.payment.update({
            where: { id: payment.id },
            data: { providerPaymentId: intent.providerPaymentId },
          });
          await tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: { status: 'SUCCEEDED', providerPaymentId: intent.providerPaymentId },
          });
          return { payment: updated, clientSecret: intent.clientSecret };
        }

        const updated = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'PAID', providerPaymentId: `mock_${orderId}` },
        });
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: 'SUCCEEDED', providerPaymentId: `mock_${orderId}` },
        });
        await tx.order.update({ where: { id: orderId }, data: { status: 'CONFIRMED' } });
        await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CONFIRMED' } });
        return updated;
      } catch (error) {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'FAILED',
            errorCode: 'CAPTURE_FAILED',
            errorMessage: error instanceof Error ? error.message : 'Unknown error',
          },
        });
        throw error;
      }
    });
  }

  async refund(userId: string, orderId: string, reason?: string, idempotencyKey?: string): Promise<unknown> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true, vendorOrders: { include: { shipment: true } } },
    });
    if (!order || order.userId !== userId) throw new NotFoundException('Order not found.');

    const shipmentStarted = order.vendorOrders.some(
      (vo) => vo.shipment && (vo.shipment.status === 'SHIPPED' || vo.shipment.status === 'DELIVERED'),
    );
    if (shipmentStarted) {
      throw new BadRequestException('Refund is unavailable after shipment starts.');
    }

    const payment = order.payments.find((p) => p.status === 'PAID');
    if (!payment) throw new BadRequestException('No paid payment to refund.');

    const stableIdempotencyKey = idempotencyKey ?? `buildora_refund_${orderId}`;

    const claimRefundRow = async (): Promise<{ id: string; status: string }> => {
      const existingRefund = await this.prisma.refund.findFirst({ where: { orderId } });
      if (existingRefund) {
        if (existingRefund.status === 'SUCCEEDED') return existingRefund;
        if (existingRefund.status === 'PENDING') {
          throw new ServiceUnavailableException('Refund outcome is still pending reconciliation.');
        }
        if (existingRefund.status === 'FAILED') {
          const claimed = await this.prisma.refund.updateMany({
            where: { id: existingRefund.id, status: 'FAILED' },
            data: { status: 'PENDING' },
          });
          if (claimed.count === 0) {
            const latest = await this.prisma.refund.findUnique({ where: { id: existingRefund.id } });
            if (latest?.status === 'SUCCEEDED') return latest;
            if (latest?.status === 'PENDING') {
              throw new ServiceUnavailableException('Refund outcome is still pending reconciliation.');
            }
            throw new ServiceUnavailableException('Refund claim failed.');
          }
          return { ...existingRefund, status: 'PENDING' };
        }
        throw new ServiceUnavailableException('Refund outcome is still pending reconciliation.');
      }

      try {
        return await this.prisma.refund.create({
          data: {
            paymentId: payment.id,
            orderId,
            amount: payment.amount,
            status: 'PENDING',
            reason,
          },
        });
      } catch (error) {
        if (error && (error as { code?: string }).code === 'P2002') {
          const latest = await this.prisma.refund.findFirst({ where: { orderId } });
          if (latest?.status === 'SUCCEEDED') return latest;
          if (latest?.status === 'PENDING') {
            throw new ServiceUnavailableException('Refund outcome is still pending reconciliation.');
          }
          if (latest?.status === 'FAILED') {
            const claimed = await this.prisma.refund.updateMany({
              where: { id: latest.id, status: 'FAILED' },
              data: { status: 'PENDING' },
            });
            if (claimed.count === 1) return { ...latest, status: 'PENDING' };
            const refreshed = await this.prisma.refund.findUnique({ where: { id: latest.id } });
            if (refreshed?.status === 'SUCCEEDED') return refreshed;
            throw new ServiceUnavailableException('Refund outcome is still pending reconciliation.');
          }
        }
        throw error;
      }
    };

    if (payment.provider === 'stripe') {
      if (!payment.providerPaymentId) {
        throw new BadRequestException('Stripe payment has no provider payment id.');
      }

      const refundRow = await claimRefundRow();
      if (refundRow.status === 'SUCCEEDED') {
        return refundRow;
      }

      let stripeSucceeded = false;
      try {
        const stripeRefund = await this.provider.createRefund({
          orderId,
          paymentId: payment.id,
          refundId: refundRow.id,
          providerPaymentId: payment.providerPaymentId,
          amount: payment.amount,
          currency: payment.currency,
          idempotencyKey: stableIdempotencyKey,
          reason,
        });

        if (stripeRefund.status !== 'succeeded') {
          await this.prisma.refund.update({
            where: { id: refundRow.id },
            data: { status: 'FAILED', providerRefundId: stripeRefund.providerRefundId ?? null },
          });
          throw new ServiceUnavailableException('Stripe refund did not succeed.');
        }
        stripeSucceeded = true;

        const completedRefund = await this.prisma.$transaction(async (tx) => {
          await tx.refund.update({
            where: { id: refundRow.id },
            data: { status: 'SUCCEEDED', providerRefundId: stripeRefund.providerRefundId },
          });
          await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
          await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
          await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CANCELLED' } });
          // Release only after Stripe confirmed the full refund.
          await releaseCouponRedemption(tx, orderId);

          for (const item of order.items) {
            const inv = await tx.inventoryItem.findUnique({ where: { listingId: item.listingId } });
            if (inv) {
              const next = Math.max(0, inv.reserved - item.quantity);
              await tx.inventoryItem.update({ where: { listingId: item.listingId }, data: { reserved: next } });
            }
          }

          return tx.refund.findUnique({ where: { id: refundRow.id } });
        });

        return completedRefund;
      } catch (error) {
        if (error instanceof ServiceUnavailableException) {
          // Keep uncertain/failed outcomes as PENDING or FAILED as set above.
          throw error;
        }
        if (!stripeSucceeded) {
          await this.prisma.refund.update({
            where: { id: refundRow.id },
            data: { status: 'FAILED' },
          }).catch(() => undefined);
        }
        throw new ServiceUnavailableException('Stripe refund failed.');
      }
    }

    const mockRefundRow = await claimRefundRow();
    if (mockRefundRow.status === 'SUCCEEDED') {
      return mockRefundRow;
    }

    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.update({
        where: { id: mockRefundRow.id },
        data: { status: 'SUCCEEDED', reason },
      });
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
      await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
      await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CANCELLED' } });
      await releaseCouponRedemption(tx, orderId);

      for (const item of order.items) {
        const inv = await tx.inventoryItem.findUnique({ where: { listingId: item.listingId } });
        if (inv) {
          const next = Math.max(0, inv.reserved - item.quantity);
          await tx.inventoryItem.update({ where: { listingId: item.listingId }, data: { reserved: next } });
        }
      }
      return refund;
    });
  }

  async reconcileRefund(actorUserId: string, refundId: string): Promise<unknown> {
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      include: {
        payment: true,
        order: { include: { items: true, vendorOrders: { include: { shipment: true } } } },
      },
    });
    if (!refund) throw new NotFoundException('Refund not found.');

    // Idempotent: already resolved.
    if (refund.status === 'SUCCEEDED' || refund.status === 'FAILED') {
      return refund;
    }
    if (refund.status !== 'PENDING') {
      throw new BadRequestException('Refund is not in a reconcilable state.');
    }

    const payment = refund.payment;
    const order = refund.order;
    if (!payment || !order) {
      throw new NotFoundException('Refund is missing payment or order.');
    }

    if (payment.provider !== 'stripe') {
      throw new BadRequestException('Reconciliation is only supported for Stripe refunds.');
    }
    if (!payment.providerPaymentId) {
      throw new BadRequestException('Stripe payment has no provider payment id.');
    }

    // Retrieve the provider refund without creating a new one.
    const expectedMinor = BigInt(stripeAmount(payment.amount, payment.currency));

    let providerRefund: { providerRefundId: string; status: string; amount?: number; currency?: string; paymentIntentId?: string; metadata?: Record<string, string | null | undefined> } | null;
    try {
      if (refund.providerRefundId) {
        providerRefund = await this.provider.retrieveRefund(refund.providerRefundId);
      } else {
        const candidates = await this.provider.listRefunds(payment.providerPaymentId);
        const matches = candidates.filter((candidate) =>
          this.isMatchingStripeRefund(candidate, refund, payment, expectedMinor),
        );
        if (matches.length !== 1) {
          throw new ServiceUnavailableException(
            'Refund outcome could not be verified; manual investigation required.',
          );
        }
        providerRefund = matches[0];
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      throw new ServiceUnavailableException('Unable to verify refund outcome with provider.');
    }

    if (!providerRefund) {
      throw new ServiceUnavailableException('Refund outcome could not be verified; remains PENDING.');
    }

    // Validate the provider refund identity before reconciliation.
    const rawProviderRefund = providerRefund as {
      paymentIntent?: unknown;
      payment_intent?: unknown;
    };
    const extractedPaymentIntent =
      typeof rawProviderRefund.paymentIntent === 'string'
        ? rawProviderRefund.paymentIntent
        : rawProviderRefund.paymentIntent &&
            typeof rawProviderRefund.paymentIntent === 'object' &&
            'id' in (rawProviderRefund.paymentIntent as Record<string, unknown>)
          ? (rawProviderRefund.paymentIntent as { id?: string }).id
          : undefined;
    const extractedPaymentIntentAlt =
      typeof rawProviderRefund.payment_intent === 'string'
        ? rawProviderRefund.payment_intent
        : rawProviderRefund.payment_intent &&
            typeof rawProviderRefund.payment_intent === 'object' &&
            'id' in (rawProviderRefund.payment_intent as Record<string, unknown>)
          ? (rawProviderRefund.payment_intent as { id?: string }).id
          : undefined;
    const providerPaymentIntentId =
      providerRefund.paymentIntentId ?? extractedPaymentIntent ?? extractedPaymentIntentAlt;
    if (providerPaymentIntentId && providerPaymentIntentId !== payment.providerPaymentId) {
      throw new ServiceUnavailableException('Refund outcome could not be verified; remains PENDING.');
    }
    if (typeof providerRefund.amount === 'number') {
      if (!providerAmountMatches(providerRefund.amount, expectedMinor)) {
        throw new ServiceUnavailableException('Refund outcome could not be verified; remains PENDING.');
      }
    }
    if (providerRefund.currency) {
      if (providerRefund.currency.toLowerCase() !== payment.currency.toLowerCase()) {
        throw new ServiceUnavailableException('Refund outcome could not be verified; remains PENDING.');
      }
    }

    const providerStatus = providerRefund.status;
    if (providerStatus === 'pending') {
      throw new ServiceUnavailableException('Refund outcome is still pending; remains PENDING.');
    }

    if (providerStatus === 'failed' || providerStatus === 'canceled') {
      const updated = await this.prisma.refund.updateMany({
        where: { id: refund.id, status: 'PENDING' },
        data: { status: 'FAILED', providerRefundId: providerRefund.providerRefundId },
      });
      if (updated.count === 0) {
        const latest = await this.prisma.refund.findUnique({ where: { id: refund.id } });
        return latest ?? refund;
      }
      return this.prisma.refund.findUnique({ where: { id: refund.id } });
    }

    if (providerStatus !== 'succeeded') {
      throw new ServiceUnavailableException('Refund outcome could not be verified; remains PENDING.');
    }

    // Stripe confirmed success: complete atomically.
    const providerRefundId = providerRefund.providerRefundId;
    const claimed = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.refund.updateMany({
        where: { id: refund.id, status: 'PENDING' },
        data: { status: 'SUCCEEDED', providerRefundId },
      });
      if (claim.count === 0) {
        return false;
      }
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });

      if (order.status === 'PENDING' || order.status === 'CONFIRMED') {
        await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
        await tx.vendorOrder.updateMany({
          where: { orderId: order.id, status: { in: ['PENDING', 'CONFIRMED'] } },
          data: { status: 'CANCELLED' },
        });
      }

      // Stripe confirmed the full refund; release the coupon usage once.
      await releaseCouponRedemption(tx, order.id);

      for (const item of order.items) {
        const inv = await tx.inventoryItem.findUnique({ where: { listingId: item.listingId } });
        if (inv) {
          const next = Math.max(0, inv.reserved - item.quantity);
          await tx.inventoryItem.update({ where: { listingId: item.listingId }, data: { reserved: next } });
        }
      }
      return true;
    });

    if (!claimed) {
      const latest = await this.prisma.refund.findUnique({ where: { id: refund.id } });
      return latest ?? refund;
    }

    return this.prisma.refund.findUnique({ where: { id: refund.id } });
  }

  async handleWebhook(
    provider: string,
    eventId: string,
    eventType: string,
    payload: Record<string, unknown>,
    rawBody: Buffer,
    signature: string,
  ): Promise<unknown> {
    const secretEnv = `${provider.toUpperCase()}_WEBHOOK_SECRET`;
    const secret = process.env[secretEnv];
    if (!secret) {
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: `${secretEnv} is not configured.`,
      });
    }
    if (!this.verifySignature(provider, rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
    if (existing?.status === 'SUCCEEDED') {
      return { received: true, duplicate: true };
    }
    if (existing?.status === 'PROCESSING') {
      return { received: true, duplicate: true };
    }
    if (existing?.status === 'FAILED') {
      const claimed = await this.prisma.webhookEvent.updateMany({
        where: { eventId, status: 'FAILED' },
        data: { status: 'PROCESSING', processedAt: null },
      });
      if (claimed.count === 0) {
        return { received: true, duplicate: true };
      }
    } else if (!existing) {
      try {
        await this.prisma.webhookEvent.create({
          data: {
            provider,
            eventId,
            eventType,
            payloadHash: this.sha256(rawBody),
            status: 'PROCESSING',
          },
        });
      } catch (error) {
        if (error && (error as { code?: string }).code === 'P2002') {
          return { received: true, duplicate: true };
        }
        throw error;
      }
    } else {
      return { received: true, duplicate: true };
    }

    try {
      await this.processWebhookEvent(provider, eventType, payload);
      await this.prisma.webhookEvent.update({
        where: { eventId },
        data: { status: 'SUCCEEDED', processedAt: new Date() },
      });
    } catch (error) {
      await this.prisma.webhookEvent.update({
        where: { eventId },
        data: { status: 'FAILED' },
      }).catch(() => undefined);
      throw error;
    }

    return { received: true, duplicate: false };
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string): Promise<unknown> {
    let event: Stripe.Event;
    try {
      event = this.provider.verifyWebhookEvent(rawBody, signature);
    } catch {
      throw new UnauthorizedException('Invalid Stripe webhook signature.');
    }

    const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId: event.id } });
    if (existing?.status === 'SUCCEEDED') {
      return { received: true, duplicate: true };
    }
    if (existing?.status === 'PROCESSING') {
      return { received: true, duplicate: true };
    }
    if (existing?.status === 'FAILED') {
      const claimed = await this.prisma.webhookEvent.updateMany({
        where: { eventId: event.id, status: 'FAILED' },
        data: { status: 'PROCESSING', processedAt: null },
      });
      if (claimed.count === 0) {
        return { received: true, duplicate: true };
      }
    } else if (!existing) {
      try {
        await this.prisma.webhookEvent.create({
          data: {
            provider: 'stripe',
            eventId: event.id,
            eventType: event.type,
            payloadHash: this.sha256(rawBody),
            status: 'PROCESSING',
          },
        });
      } catch (error) {
        if (error && (error as { code?: string }).code === 'P2002') {
          return { received: true, duplicate: true };
        }
        throw error;
      }
    } else {
      return { received: true, duplicate: true };
    }

    try {
      await this.processStripeEvent(event);
      await this.prisma.webhookEvent.update({
        where: { eventId: event.id },
        data: { status: 'SUCCEEDED', processedAt: new Date() },
      });
      return { received: true, duplicate: false };
    } catch (error) {
      await this.prisma.webhookEvent.update({
        where: { eventId: event.id },
        data: { status: 'FAILED' },
      }).catch(() => undefined);
      throw error;
    }

    return { received: true, duplicate: false };
  }

  private async processStripeEvent(event: Stripe.Event): Promise<{ outcome: string }> {
    if (event.type === 'payment_intent.succeeded') {
      const intent = event.data.object;
      const orderId = typeof intent.metadata?.orderId === 'string' ? intent.metadata.orderId : null;
      const paymentId = typeof intent.metadata?.paymentId === 'string' ? intent.metadata.paymentId : null;
      if (!orderId || !paymentId) {
        throw new BadRequestException('Stripe event is missing internal identifiers.');
      }

      let outcome = 'processed';
      await this.prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUnique({ where: { id: paymentId } });
        if (!payment || payment.orderId !== orderId || payment.provider !== 'stripe' || payment.providerPaymentId !== intent.id) {
          throw new BadRequestException('Stripe event does not match an internal payment.');
        }

        const expectedAmount = BigInt(stripeAmount(payment.amount, payment.currency));
        if (
          !providerAmountMatches(intent.amount, expectedAmount) ||
          payment.currency.toLowerCase() !== intent.currency
        ) {
          throw new BadRequestException('Stripe event amount or currency does not match.');
        }

        if (payment.status === 'PAID' || payment.status === 'REFUNDED') {
          outcome = 'already_paid';
          return;
        }
        if (payment.status === 'FAILED') {
          outcome = 'recovered';
        }
        if (payment.status !== 'PENDING' && payment.status !== 'FAILED') {
          return;
        }

        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'PAID', providerPaymentId: intent.id },
        });

        const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
        if (order?.status === 'PENDING') {
          await tx.order.updateMany({ where: { id: orderId, status: 'PENDING' }, data: { status: 'CONFIRMED' } });
          await tx.vendorOrder.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'CONFIRMED' } });
        } else {
          outcome = 'order_ineligible';
        }
      });
      return { outcome };
    }

    if (event.type === 'payment_intent.payment_failed') {
      const intent = event.data.object;
      const paymentId = typeof intent.metadata?.paymentId === 'string' ? intent.metadata.paymentId : null;
      if (!paymentId) {
        throw new BadRequestException('Stripe event is missing internal identifiers.');
      }

      const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
      if (!payment || payment.provider !== 'stripe' || (intent.metadata?.orderId && payment.orderId !== intent.metadata.orderId)) {
        throw new BadRequestException('Stripe event does not match an internal payment.');
      }
      if (payment.providerPaymentId && payment.providerPaymentId !== intent.id) {
        throw new BadRequestException('Stripe event does not match an internal payment.');
      }
      if (payment.status === 'PENDING') {
        await this.prisma.payment.updateMany({
          where: { id: paymentId, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
      }
      return { outcome: 'processed' };
    }

    return { outcome: 'ignored' };
  }

  private async processWebhookEvent(
    provider: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const orderId = typeof payload.orderId === 'string' ? payload.orderId : null;
    const providerPaymentId =
      typeof payload.providerPaymentId === 'string' ? payload.providerPaymentId : null;

    if (eventType === 'payment.succeeded' && orderId) {
      await this.applyPaymentSuccess(orderId, providerPaymentId ?? `${provider}_${orderId}`);
    } else if (eventType === 'payment.failed' && orderId) {
      await this.applyPaymentFailure(orderId);
    } else if (eventType === 'refund.succeeded' && orderId) {
      // Reconciliation only; full refund already handled synchronously.
    }
  }

  private async applyPaymentSuccess(orderId: string, providerPaymentId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({ where: { orderId, status: 'PENDING' } });
      if (!payment) return;

      // Record the paid attempt, but only confirm the order when it is still
      // PENDING. A late success after cancellation must not reopen the order.
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'PAID', providerPaymentId },
      });

      const confirmed = await tx.order.updateMany({
        where: { id: orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
      if (confirmed.count === 0) return;

      await tx.vendorOrder.updateMany({
        where: { orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
    });
  }

  private async applyPaymentFailure(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { orderId, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
    });
  }

  private verifySignature(
    provider: string,
    rawBody: Buffer,
    signature: string,
    secret: string,
  ): boolean {
    if (provider === 'stripe') {
      const parts = signature.split(',').reduce<Record<string, string>>((acc, part) => {
        const [key, value] = part.split('=');
        if (key && value) acc[key] = value;
        return acc;
      }, {});
      const timestamp = parts.t;
      const v1 = parts.v1;
      if (!timestamp || !v1) return false;
      const age = Math.abs(Date.now() / 1000 - Number(timestamp));
      if (age > 300) return false;
      const expected = createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody.toString('utf8')}`)
        .digest('hex');
      try {
        return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1, 'hex'));
      } catch {
        return false;
      }
    }

    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    try {
      return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
    } catch {
      return false;
    }
  }

  private sha256(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  private metadataValue(metadata: Record<string, string | null | undefined> | undefined, keys: string[]): string | null {
    if (!metadata) return null;
    for (const key of keys) {
      const value = metadata[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
    return null;
  }

  private isMatchingStripeRefund(
    candidate: {
      providerRefundId: string;
      amount?: number;
      currency?: string;
      paymentIntentId?: string;
      paymentIntent?: unknown;
      payment_intent?: unknown;
      metadata?: Record<string, string | null | undefined>;
    },
    refund: { id: string; orderId: string },
    payment: { providerPaymentId: string | null; currency: string; amount: unknown },
    expectedMinor: bigint,
  ): boolean {
    const candidatePaymentIntentId =
      candidate.paymentIntentId ??
      (typeof candidate.paymentIntent === 'string'
        ? candidate.paymentIntent
        : candidate.paymentIntent &&
            typeof candidate.paymentIntent === 'object' &&
            'id' in (candidate.paymentIntent as Record<string, unknown>)
          ? (candidate.paymentIntent as { id?: string }).id
          : undefined) ??
      (typeof candidate.payment_intent === 'string'
        ? candidate.payment_intent
        : candidate.payment_intent &&
            typeof candidate.payment_intent === 'object' &&
            'id' in (candidate.payment_intent as Record<string, unknown>)
          ? (candidate.payment_intent as { id?: string }).id
          : undefined);
    if (!candidatePaymentIntentId || candidatePaymentIntentId !== payment.providerPaymentId) {
      return false;
    }
    if (typeof candidate.amount !== 'number' || !providerAmountMatches(candidate.amount, expectedMinor)) {
      return false;
    }
    if (!candidate.currency || candidate.currency.toLowerCase() !== payment.currency.toLowerCase()) {
      return false;
    }

    const metadata = candidate.metadata;
    const candidateRefundId = this.metadataValue(metadata, [
      'buildoraRefundId',
      'buildora_refund_id',
      'refundId',
      'refund_id',
    ]);
    const candidateOrderId = this.metadataValue(metadata, [
      'buildoraOrderId',
      'buildora_order_id',
      'orderId',
      'order_id',
    ]);

    if (candidateRefundId !== refund.id) return false;
    if (candidateOrderId !== refund.orderId) return false;

    return true;
  }
}
