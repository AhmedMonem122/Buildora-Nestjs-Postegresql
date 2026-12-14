import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { PlatformAuthorizationGuard } from '../../common/auth/platform-authorization.guard.js';
import { RequirePlatformPermission } from '../../common/decorators/require-platform-permission.decorator.js';
import { PaymentsService } from './payments.service.js';
import { CapturePaymentDto } from './dto/capture-payment.dto.js';
import { RefundPaymentDto } from './dto/refund-payment.dto.js';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @ApiBearerAuth()
  @Post('orders/:orderId/capture')
  @ApiOperation({
    summary: 'Capture or create a payment for an order',
    description:
      'Idempotent per payment. Stripe uses one stable PaymentIntent per payment, so retries never create a second intent. A transaction is never held while Stripe is called. If the order stops being payable during initiation, no client secret is returned and the intent is cancelled.',
  })
  @ApiResponse({
    status: 200,
    description: 'Payment captured (mock) or PaymentIntent created (Stripe).',
  })
  @ApiResponse({
    status: 201,
    description: 'Payment captured (mock) or PaymentIntent created (Stripe).',
  })
  @ApiResponse({
    status: 409,
    description:
      'The order is no longer payable (ORDER_STATE_CHANGED). No payment session was issued.',
  })
  async capture(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe({ version: 7 })) orderId: string,
    @Body() body?: CapturePaymentDto,
  ): Promise<unknown> {
    return this.service.capture(user.userId, orderId, body?.idempotencyKey);
  }

  @ApiBearerAuth()
  @Post('orders/:orderId/refund')
  @ApiOperation({ summary: 'Refund an order (full refund)' })
  @ApiResponse({ status: 200, description: 'Refund completed or already exists.' })
  @ApiResponse({ status: 201, description: 'Refund completed or already exists.' })
  async refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe({ version: 7 })) orderId: string,
    @Body() body?: RefundPaymentDto,
  ): Promise<unknown> {
    return this.service.refund(user.userId, orderId, body?.reason, body?.idempotencyKey);
  }

  @UseGuards(PlatformAuthorizationGuard)
  @ApiBearerAuth()
  @Post('refunds/:refundId/reconcile')
  @RequirePlatformPermission('platform.admin.manage')
  @ApiOperation({ summary: 'Reconcile an uncertain (PENDING) Stripe refund (platform admin only)' })
  @ApiResponse({ status: 200, description: 'Refund reconciled or already resolved.' })
  async reconcileRefund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('refundId', new ParseUUIDPipe({ version: 7 })) refundId: string,
  ): Promise<unknown> {
    return this.service.reconcileRefund(user.userId, refundId);
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiOperation({ summary: 'Process a payment provider webhook (generic/mock)' })
  async webhook(
    @Param('provider') provider: string,
    @Req() req: Request,
    @Body() body: Record<string, unknown>,
  ): Promise<unknown> {
    const signature =
      (req.headers['stripe-signature'] as string | undefined) ??
      (req.headers['x-webhook-signature'] as string | undefined) ??
      '';
    const eventId = typeof body.eventId === 'string' ? body.eventId : (body.id as string);
    const eventType = typeof body.type === 'string' ? body.type : (body.eventType as string);
    if (!eventId || !eventType) {
      throw new BadRequestException('Webhook payload must include eventId and eventType.');
    }
    return this.service.handleWebhook(
      provider,
      eventId,
      eventType,
      body,
      req.rawBody ?? Buffer.from(JSON.stringify(body)),
      signature,
    );
  }
}
