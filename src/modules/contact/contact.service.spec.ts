import { ContactService } from './contact.service.js';
import type { EmailService } from '../../infrastructure/email/email.service.js';

describe('ContactService', () => {
  it('delegates the validated payload to the email service', async () => {
    const sendContactMessage = vi.fn().mockResolvedValue(undefined);
    const service = new ContactService({ sendContactMessage } as unknown as EmailService);

    await expect(
      service.send({
        name: 'Mona Hassan',
        email: 'mona@example.test',
        subject: 'Bulk order',
        message: 'I would like a quote for 200 bags of cement.',
      }),
    ).resolves.toEqual({ received: true });

    expect(sendContactMessage).toHaveBeenCalledWith({
      name: 'Mona Hassan',
      email: 'mona@example.test',
      subject: 'Bulk order',
      message: 'I would like a quote for 200 bags of cement.',
    });
  });
});
