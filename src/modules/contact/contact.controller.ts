import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import {
  FailClosedRateLimit,
  RateLimitTargets,
} from '../../common/rate-limit/rate-limit.decorator.js';
import { ContactService } from './contact.service.js';
import { SendContactMessageDto } from './dto/send-contact-message.dto.js';

export const CONTACT_RATE_LIMITS = [
  { scope: 'contact-ip', subject: 'ip', limit: 10, windowMs: 15 * 60_000 },
  { scope: 'contact-email', subject: 'body.email', limit: 5, windowMs: 15 * 60_000 },
] as const;

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  @Public()
  @FailClosedRateLimit()
  @RateLimitTargets(CONTACT_RATE_LIMITS)
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Send a message through the public contact form',
    description:
      'Validates the payload and emails it to the support inbox using the Pug-rendered Brevo template. Always returns 202 when accepted; delivery failures are logged server-side only.',
  })
  @ApiAcceptedResponse({
    description: 'The message was accepted for delivery.',
    schema: { example: { success: true, data: { received: true } } },
  })
  @ApiBadRequestResponse({ description: 'The request body failed validation.' })
  async send(@Body() dto: SendContactMessageDto): Promise<{ received: true }> {
    return this.contactService.send(dto);
  }
}
