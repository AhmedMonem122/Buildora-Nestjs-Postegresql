import type { PinoLogger } from 'nestjs-pino';
import { ConsoleEmailProvider } from './console-email.provider.js';
import type { EmailMessage } from './email.provider.js';

describe('ConsoleEmailProvider', () => {
  const token = 'a'.repeat(43);
  const message: EmailMessage = {
    to: { email: 'buyer@example.test' },
    subject: 'Verify your Buildora email address',
    html: `<a href="https://app.test/auth/verify-email?token=${token}">Verify</a>`,
    text: `https://app.test/auth/verify-email?token=${token}`,
    tags: ['email-verification'],
  };

  it('logs only allow-listed delivery metadata at debug', async () => {
    const debug = vi.fn();
    const logger = { setContext: vi.fn(), debug } as unknown as PinoLogger;
    const provider = new ConsoleEmailProvider(logger);

    await provider.send(message);

    expect(debug).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(debug.mock.calls[0]);

    expect(log).toContain('buyer@example.test');
    expect(log).toContain('email-verification');
    expect(log).not.toContain(token);
    expect(log).not.toContain('verify-email?token');
    expect(log).not.toContain('html');
    expect(log).not.toContain('text');
  });
});
