import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  Inject,
} from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Payment, PaymentAttempt, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type {
  CreatedPaymentIntent,
  PaymentProvider,
} from '../../infrastructure/payments/payment-provider.js';
import { PAYMENT_PROVIDER } from '../../infrastructure/payments/payment-provider.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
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

/**
 * Stripe keeps an idempotency key for 24 hours. A replay after that window
 * creates a new PaymentIntent, so the key is only replayed below this limit.
 * The margin keeps the boundary away from the provider limit.
 */
const PAYMENT_INTENT_KEY_TTL_MS = 23 * 60 * 60 * 1000;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  /**
   * Starts a payment in three durable steps, so no database transaction or row
   * lock is held while a provider request is in flight:
   *
   * 1. A short transaction locks the order row and claims the single in-flight
   *    payment attempt. The attempt row is the durable marker that a provider
   *    call may be unresolved.
   * 2. The provider call runs with no transaction open. Stripe uses the stable
   *    key `buildora_payment_intent_<paymentId>`, so a retry or a crash replay
   *    returns the same PaymentIntent and never creates a second one.
   * 3. A second short transaction locks the order row again, re-reads the real
   *    state, and only then stores the provider id and returns the client
   *    secret. If the order stopped being payable, no payment session is
   *    issued and the intent is cancelled.
   */
  async capture(userId: string, orderId: string, idempotencyKey?: string): Promise<unknown> {
    const claim = await this.claimPaymentInitiation(userId, orderId, idempotencyKey);
    if (claim.alreadyPaid) return claim.payment;

    const payment = claim.payment;
    if (payment.provider !== 'stripe') {
      return this.captureMockPayment(payment, claim.attemptId);
    }

    let intent: CreatedPaymentIntent;
    try {
      intent = await this.ensurePaymentIntent(payment, claim.attempt);
    } catch (error) {
      await this.failAttempt(claim.attemptId, error);
      throw error;
    }

    return this.finalizePaymentInitiation(payment, claim.attemptId, intent);
  }

  /**
   * Resumes the PaymentIntent of a payment whose local id was never stored, for
   * example after a crash between the provider call and the database write.
   * The call is idempotent per payment, so it can never create a second intent.
   */
  async resolvePendingPaymentIntent(paymentId: string): Promise<string> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.provider !== 'stripe') {
      throw new BadRequestException('Only Stripe payments have a PaymentIntent.');
    }

    const pendingAttempt = await this.prisma.paymentAttempt.findFirst({
      where: { paymentId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });

    const intent = await this.ensurePaymentIntent(payment, pendingAttempt);

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { id: paymentId, providerPaymentId: null },
        data: { providerPaymentId: intent.providerPaymentId },
      });
      if (pendingAttempt) {
        await tx.paymentAttempt.updateMany({
          where: { id: pendingAttempt.id, status: 'PENDING' },
          data: { status: 'SUCCEEDED', providerPaymentId: intent.providerPaymentId },
        });
      }
    });

    return intent.providerPaymentId;
  }

  /** Short, durable claim of the single in-flight payment attempt. */
  private async claimPaymentInitiation(
    userId: string,
    orderId: string,
    idempotencyKey?: string,
  ): Promise<{
    payment: Payment;
    attemptId: string;
    attempt: PaymentAttempt | null;
    alreadyPaid: boolean;
  }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;

      const order = await tx.order.findFirst({ where: { id: orderId, userId } });
      if (!order) throw new NotFoundException('Order not found.');

      if (idempotencyKey) {
        const replayed = await tx.paymentAttempt.findUnique({ where: { idempotencyKey } });
        if (replayed) {
          if (replayed.orderId !== orderId) {
            throw new BadRequestException('The idempotency key belongs to another order.');
          }
          const replayedPayment = await tx.payment.findUnique({ where: { id: replayed.paymentId } });
          if (!replayedPayment) throw new NotFoundException('Pending payment not found.');
          if (replayedPayment.status === 'PAID' || replayedPayment.status === 'REFUNDED') {
            return {
              payment: replayedPayment,
              attemptId: replayed.id,
              attempt: replayed,
              alreadyPaid: true,
            };
          }
        }
      }

      if (order.status !== 'PENDING') {
        const paid = await tx.payment.findFirst({ where: { orderId, status: 'PAID' } });
        if (paid) return { payment: paid, attemptId: '', attempt: null, alreadyPaid: true };
        throw new BadRequestException('Order is not payable.');
      }

      const payment = await tx.payment.findFirst({ where: { orderId, status: 'PENDING' } });
      if (!payment) {
        const paid = await tx.payment.findFirst({ where: { orderId, status: 'PAID' } });
        if (paid) return { payment: paid, attemptId: '', attempt: null, alreadyPaid: true };
        throw new NotFoundException('Pending payment not found.');
      }

      // Reuse the in-flight attempt so a retry cannot create a second intent.
      const inFlight = await tx.paymentAttempt.findFirst({
        where: { paymentId: payment.id, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      });
      if (inFlight) {
        return { payment, attemptId: inFlight.id, attempt: inFlight, alreadyPaid: false };
      }

      try {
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
        return { payment, attemptId: attempt.id, attempt, alreadyPaid: false };
      } catch (error) {
        if (error && (error as { code?: string }).code === 'P2002') {
          const existing = idempotencyKey
            ? await tx.paymentAttempt.findUnique({ where: { idempotencyKey } })
            : await tx.paymentAttempt.findFirst({
                where: { paymentId: payment.id, status: 'PENDING' },
                orderBy: { createdAt: 'desc' },
              });
          if (!existing) throw error;
          return { payment, attemptId: existing.id, attempt: existing, alreadyPaid: false };
        }
        throw error;
      }
    });
  }

  /**
   * Provider call with no transaction open. Idempotent per payment while the
   * creation key is still valid. After the key expires the intent is found on
   * the provider side instead of replaying the key, because a replay would
   * create a second PaymentIntent.
   */
  private async ensurePaymentIntent(
    payment: Payment,
    attempt: PaymentAttempt | null,
  ): Promise<CreatedPaymentIntent> {
    if (payment.providerPaymentId) {
      return this.provider.retrievePaymentIntent(payment.providerPaymentId);
    }

    const attemptCreatedAt =
      attempt?.createdAt instanceof Date ? attempt.createdAt.getTime() : Date.now();
    const keyExpired = Date.now() - attemptCreatedAt >= PAYMENT_INTENT_KEY_TTL_MS;

    if (!keyExpired) {
      return this.provider.createPaymentIntent({
        orderId: payment.orderId,
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        idempotencyKey: `buildora_payment_intent_${payment.id}`,
      });
    }

    const recovered = await this.provider.findPaymentIntentForPayment(payment.id);
    if (recovered) return recovered;

    // No intent exists for this payment, so the expired key is replaced by a
    // fresh stable key. The old intent was never exposed: the client secret is
    // only returned after the provider id is persisted.
    return this.provider.createPaymentIntent({
      orderId: payment.orderId,
      paymentId: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      idempotencyKey: `buildora_payment_intent_recover_${payment.id}`,
    });
  }

  /** Second short transaction: commit the intent only if the order is payable. */
  private async finalizePaymentInitiation(
    payment: Payment,
    attemptId: string,
    intent: CreatedPaymentIntent,
  ): Promise<unknown> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${payment.orderId}::uuid FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: payment.orderId },
        select: { status: true },
      });
      const current = await tx.payment.findUnique({ where: { id: payment.id } });
      if (!current) throw new NotFoundException('Payment not found.');

      // Keep the provider id even when the order is no longer payable: it is
      // the only handle used to cancel or refund this intent later.
      if (!current.providerPaymentId) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { providerPaymentId: intent.providerPaymentId },
        });
      }

      // The payment already succeeded (for example the webhook arrived first).
      // Money was taken, so the intent must not be cancelled and the caller gets
      // the settled payment instead of a new session.
      const settled =
        current.status === 'PAID' ||
        current.status === 'REFUNDED' ||
        order?.status === 'CONFIRMED' ||
        order?.status === 'COMPLETED';
      const payable = !settled && order?.status === 'PENDING' && current.status === 'PENDING';
      await tx.paymentAttempt.update({
        where: { id: attemptId },
        data: {
          status: payable || settled ? 'SUCCEEDED' : 'FAILED',
          providerPaymentId: intent.providerPaymentId,
          errorCode: payable || settled ? null : 'ORDER_NOT_PAYABLE',
          errorMessage:
            payable || settled ? null : 'The order stopped being payable during payment initiation.',
        },
      });

      return { payable, settled, current };
    });

    if (outcome.settled) {
      return outcome.current;
    }

    if (!outcome.payable) {
      // The session must never be usable after the order became ineligible.
      await this.cancelUnusableIntent(intent.providerPaymentId);
      throw new ConflictException({
        code: ERROR_CODES.ORDER_STATE_CHANGED,
        message: 'The order is no longer payable. No payment session was issued.',
      });
    }

    return {
      payment: { ...outcome.current, providerPaymentId: intent.providerPaymentId },
      clientSecret: intent.clientSecret,
    };
  }

  /** Best effort: an unused intent is cancelled; any failure stays recoverable. */
  private async cancelUnusableIntent(providerPaymentId: string): Promise<void> {
    try {
      await this.provider.cancelPaymentIntent(providerPaymentId);
    } catch {
      // The order cancellation path retries this with the stored provider id.
    }
  }

  private async failAttempt(attemptId: string, error: unknown): Promise<void> {
    try {
      await this.prisma.paymentAttempt.update({
        where: { id: attemptId },
        data: {
          status: 'FAILED',
          errorCode: 'CAPTURE_FAILED',
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    } catch {
      // The provider error is the one worth reporting; the attempt stays PENDING
      // and is reused or resolved by the next retry.
    }
  }

  /** The mock provider is synchronous and has no network call to wait for. */
  private async captureMockPayment(payment: Payment, attemptId: string): Promise<unknown> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${payment.orderId}::uuid FOR UPDATE`;

      const order = await tx.order.findUnique({
        where: { id: payment.orderId },
        select: { status: true },
      });
      if (order?.status !== 'PENDING') {
        throw new ConflictException({
          code: ERROR_CODES.ORDER_STATE_CHANGED,
          message: 'The order is no longer payable.',
        });
      }

      const providerPaymentId = `mock_${payment.orderId}`;
      const claimed = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: 'PAID', providerPaymentId },
      });
      if (claimed.count === 0) {
        const latest = await tx.payment.findUnique({ where: { id: payment.id } });
        if (!latest) throw new NotFoundException('Payment not found.');
        return latest;
      }

      await tx.paymentAttempt.update({
        where: { id: attemptId },
        data: { status: 'SUCCEEDED', providerPaymentId },
      });
      await tx.order.updateMany({
        where: { id: payment.orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
      await tx.vendorOrder.updateMany({
        where: { orderId: payment.orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });

      return tx.payment.findUnique({ where: { id: payment.id } });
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

    const claimRefundRow = (): Promise<{ id: string; status: string }> =>
      this.claimFullRefund(payment, orderId, reason);

    if (payment.provider === 'stripe') {
      if (!payment.providerPaymentId) {
        throw new BadRequestException('Stripe payment has no provider payment id.');
      }

      const refundRow = await claimRefundRow();
      if (refundRow.status === 'SUCCEEDED') {
        return refundRow;
      }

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
          // A provider-confirmed failure is already stored as FAILED.
          throw error;
        }
        // The provider outcome is unknown (timeout, network error, database
        // error after provider success). The only safe state is PENDING:
        // reconciliation resolves it, and a retry is blocked until resolved.
        // Marking it FAILED would allow a second refund after the idempotency
        // key expires.
        throw new ServiceUnavailableException({
          code: ERROR_CODES.PAYMENT_CANCELLATION_UNCONFIRMED,
          message: 'Stripe refund outcome is unknown; the refund stays pending reconciliation.',
        });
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

  /**
   * Asks the provider to cancel a PaymentIntent. The result is the only proof
   * that the payment cannot succeed any more, so callers must not release
   * coupon usage unless the outcome is `canceled`.
   */
  async cancelPaymentIntent(providerPaymentId: string): Promise<unknown> {
    return this.provider.cancelPaymentIntent(providerPaymentId);
  }

  /**
   * Returns the single logical full-refund row of an order, creating it when
   * needed. A SUCCEEDED row is reused, a FAILED row is re-claimed, and a
   * PENDING row means the outcome is still unknown.
   */
  private async claimFullRefund(
    payment: { id: string; amount: Prisma.Decimal },
    orderId: string,
    reason?: string,
  ): Promise<{ id: string; status: string }> {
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
  }

  /**
   * Completes a full refund that was already confirmed by the provider.
   *
   * The refund row is claimed with a conditional update, so a duplicate
   * completion cannot release coupon usage twice. Inventory was already
   * released when the order was cancelled, so it is not released again here.
   */
  private async completeFullRefund(
    refundId: string,
    paymentId: string,
    orderId: string,
    providerRefundId?: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refund.updateMany({
        where: { id: refundId, status: 'PENDING' },
        data: { status: 'SUCCEEDED', providerRefundId: providerRefundId ?? null },
      });
      if (claimed.count === 0) return;

      await tx.payment.update({ where: { id: paymentId }, data: { status: 'REFUNDED' } });
      await tx.order.updateMany({
        where: { id: orderId, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'CANCELLED' },
      });
      await tx.vendorOrder.updateMany({
        where: { orderId, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: { status: 'CANCELLED' },
      });
      // Release only after the full refund is confirmed.
      await releaseCouponRedemption(tx, orderId);
    });
  }

  /**
   * Handles a provider-confirmed payment for an order that is already
   * cancelled. The order is never reconfirmed. Instead the money is returned
   * through the single full-refund row of the parent order.
   *
   * A failed or unconfirmed refund throws a retryable error so the webhook
   * event stays FAILED and the refund row stays recoverable through
   * reconciliation. Nothing is reported as successful unless it is.
   */
  private async refundLatePaymentForCancelledOrder(
    orderId: string,
    paymentId: string,
  ): Promise<'refunded' | 'refund_already_completed'> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.orderId !== orderId) {
      throw new NotFoundException('Payment not found for this order.');
    }

    const refundRow = await this.claimFullRefund(payment, orderId, 'Late payment on a cancelled order.');
    if (refundRow.status === 'SUCCEEDED') return 'refund_already_completed';

    if (payment.provider !== 'stripe') {
      // The mock provider confirms refunds synchronously.
      await this.completeFullRefund(refundRow.id, payment.id, orderId);
      return 'refunded';
    }

    if (!payment.providerPaymentId) {
      throw new ServiceUnavailableException(
        'Stripe payment has no provider payment id; the full refund stays pending.',
      );
    }

    let providerRefund: { providerRefundId: string; status: string };
    try {
      providerRefund = await this.provider.createRefund({
        orderId,
        paymentId: payment.id,
        refundId: refundRow.id,
        providerPaymentId: payment.providerPaymentId,
        amount: payment.amount,
        currency: payment.currency,
        idempotencyKey: `buildora_refund_${orderId}`,
        reason: 'Late payment on a cancelled order.',
      });
    } catch {
      // The provider outcome is unknown. Keep the row PENDING so reconciliation
      // can still resolve it; never report success.
      throw new ServiceUnavailableException('Late full refund outcome is unknown; it stays recoverable.');
    }

    if (providerRefund.status !== 'succeeded') {
      await this.prisma.refund.update({
        where: { id: refundRow.id },
        data: { status: 'FAILED', providerRefundId: providerRefund.providerRefundId ?? null },
      });
      throw new ServiceUnavailableException('Late full refund did not succeed.');
    }

    await this.completeFullRefund(refundRow.id, payment.id, orderId, providerRefund.providerRefundId);
    return 'refunded';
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
      let refundRequired = false;
      let refundPaymentId: string | null = null;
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

        if (payment.status === 'REFUNDED') {
          outcome = 'already_refunded';
          return;
        }

        if (payment.status !== 'PAID') {
          if (payment.status !== 'PENDING' && payment.status !== 'FAILED') {
            outcome = 'ignored_payment_state';
            return;
          }
          // Record the money that was actually taken, even when the local
          // cancellation already marked the payment as failed.
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: 'PAID', providerPaymentId: intent.id },
          });
          if (payment.status === 'FAILED') {
            outcome = 'recovered';
          }
        }

        const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
        if (!order) {
          throw new BadRequestException('Stripe event order is missing.');
        }
        if (order.status === 'PENDING') {
          const confirmed = await tx.order.updateMany({
            where: { id: orderId, status: 'PENDING' },
            data: { status: 'CONFIRMED' },
          });
          if (confirmed.count > 0) {
            await tx.vendorOrder.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'CONFIRMED' } });
          }
          return;
        }
        if (order.status === 'CANCELLED') {
          // Never reconfirm a cancelled order. The money is returned through
          // the single full-refund row of the parent order instead.
          refundRequired = true;
          refundPaymentId = payment.id;
          return;
        }

        outcome = 'order_ineligible';
      });

      if (refundRequired && refundPaymentId) {
        // Runs outside the transaction because it calls the provider. A failed
        // or unconfirmed refund throws, so the event stays FAILED and retryable.
        await this.refundLatePaymentForCancelledOrder(orderId, refundPaymentId);
        outcome = 'late_success_refunded';
      }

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
    let latePaymentId: string | null = null;

    await this.prisma.$transaction(async (tx) => {
      const pendingPayment = await tx.payment.findFirst({ where: { orderId, status: 'PENDING' } });
      const payment = pendingPayment ?? (await tx.payment.findFirst({ where: { orderId, status: 'PAID' } }));
      if (!payment) return;

      // Record the paid attempt, but only confirm the order when it is still
      // PENDING. A late success after cancellation must not reopen the order.
      if (pendingPayment) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'PAID', providerPaymentId },
        });
      }

      const confirmed = await tx.order.updateMany({
        where: { id: orderId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
      if (confirmed.count > 0) {
        await tx.vendorOrder.updateMany({
          where: { orderId, status: 'PENDING' },
          data: { status: 'CONFIRMED' },
        });
        return;
      }

      const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
      if (order?.status === 'CANCELLED') {
        latePaymentId = payment.id;
      }
    });

    if (latePaymentId) {
      await this.refundLatePaymentForCancelledOrder(orderId, latePaymentId);
    }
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
