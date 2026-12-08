import { BadRequestException, Controller, Headers, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@Controller('stripe')
export class StripeWebhookController {
  constructor(private readonly service: PaymentsService) {}

  @Public()
  @Post('webhook')
  @ApiOperation({ summary: 'Process a Stripe Test Mode webhook (provider-to-server)' })
  @ApiHeader({ name: 'stripe-signature', required: true, description: 'Stripe webhook signature.' })
  @ApiResponse({ status: 200, description: 'Webhook accepted or duplicate.' })
  @ApiResponse({ status: 400, description: 'Invalid signature or invalid payload.' })
  async webhook(
    @Req() req: Request,
    @Headers('stripe-signature') signature?: string,
  ): Promise<unknown> {
    if (!signature) {
      throw new BadRequestException('Missing Stripe signature.');
    }

    return this.service.handleStripeWebhook(req.rawBody ?? Buffer.from(''), signature);
  }
}
