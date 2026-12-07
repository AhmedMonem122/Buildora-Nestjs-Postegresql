import { BadRequestException, Body, Controller, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Post('orders/:orderId/capture')
  @ApiOperation({ summary: 'Capture (mock) payment for an order' })
  async capture(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe({ version: 7 })) orderId: string,
    @Body() body?: { idempotencyKey?: string },
  ): Promise<unknown> {
    return this.service.capture(user.userId, orderId, body?.idempotencyKey);
  }

  @Post('orders/:orderId/refund')
  @ApiOperation({ summary: 'Refund an order (full refund)' })
  async refund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe({ version: 7 })) orderId: string,
    @Body() body?: { idempotencyKey?: string; reason?: string },
  ): Promise<unknown> {
    return this.service.refund(user.userId, orderId, body?.reason, body?.idempotencyKey);
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiOperation({ summary: 'Process a payment provider webhook' })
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