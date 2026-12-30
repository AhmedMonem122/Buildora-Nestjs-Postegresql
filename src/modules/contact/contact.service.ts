import { Injectable } from '@nestjs/common';
import { EmailService } from '../../infrastructure/email/email.service.js';
import type { SendContactMessageDto } from './dto/send-contact-message.dto.js';

@Injectable()
export class ContactService {
  constructor(private readonly emailService: EmailService) {}

  /**
   * Delivers the contact message to the support inbox through the configured
   * Brevo/Pug email pipeline. Provider failures are logged and swallowed by
   * the email service so the public endpoint never leaks delivery internals.
   */
  async send(dto: SendContactMessageDto): Promise<{ received: true }> {
    await this.emailService.sendContactMessage({
      name: dto.name,
      email: dto.email,
      subject: dto.subject,
      message: dto.message,
    });

    return { received: true };
  }
}
