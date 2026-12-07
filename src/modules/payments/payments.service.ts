import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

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
          if (payment) return payment;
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
    return this.prisma.$transaction(async (tx) => {
      if (idempotencyKey) {
        const existingAttempt = await tx.paymentAttempt.findUnique({
          where: { idempotencyKey },
        });
        if (existingAttempt) {
          const refund = await tx.refund.findFirst({ where: { orderId } });
          if (refund) return refund;
        }
      }

      const order = await tx.order.findUnique({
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

      const existingRefund = await tx.refund.findFirst({ where: { orderId } });
      if (existingRefund) {
        return existingRefund;
      }

      const payment = order.payments.find((p) => p.status === 'PAID');
      if (!payment) throw new BadRequestException('No paid payment to refund.');

      const refund = await tx.refund.create({
        data: { paymentId: payment.id, orderId, amount: payment.amount, status: 'SUCCEEDED', reason },
      });
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
      await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
      await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CANCELLED' } });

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
    if (existing) {
      return { received: true, duplicate: true };
    }

    const payloadHash = this.sha256(rawBody);
    await this.prisma.webhookEvent.create({
      data: {
        provider,
        eventId,
        eventType,
        payloadHash,
        status: 'PROCESSING',
      },
    });

    try {
      await this.processWebhookEvent(provider, eventType, payload);
      await this.prisma.webhookEvent.update({
        where: { eventId },
        data: { status: 'PROCESSED', processedAt: new Date() },
      });
    } catch (error) {
      await this.prisma.webhookEvent.update({
        where: { eventId },
        data: { status: 'FAILED' },
      });
      throw error;
    }

    return { received: true, duplicate: false };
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
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'PAID', providerPaymentId },
      });
      await tx.order.update({ where: { id: orderId }, data: { status: 'CONFIRMED' } });
      await tx.vendorOrder.updateMany({ where: { orderId }, data: { status: 'CONFIRMED' } });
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
}
