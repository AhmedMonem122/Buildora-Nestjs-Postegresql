import type { ConfigService } from '@nestjs/config';
import type { PinoLogger } from 'nestjs-pino';
import { EmailDeliveryError } from './email-delivery.error.js';
import type { EmailMessage, EmailProvider } from './email.provider.js';
import { EmailService } from './email.service.js';

const token = 'a'.repeat(43);
const apiKey = 'test-only-brevo-key';

interface Harness {
  service: EmailService;
  send: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

function createHarness(providerMode: 'console' | 'brevo' = 'brevo'): Harness {
  const send = vi.fn().mockResolvedValue(undefined);
  const debug = vi.fn();
  const error = vi.fn();
  const provider = { send } as unknown as EmailProvider;
  const configService = {
    getOrThrow: vi.fn((key: string) =>
      key === 'email'
        ? {
            provider: providerMode,
            brevoApiKey: apiKey,
            fromAddress: 'no-reply@example.test',
            fromName: 'Buildora',
            timeoutMs: 5000,
            retryAttempts: 2,
            retryBaseDelayMs: 500,
            webAppUrl: 'https://app.example.test',
          }
        : undefined,
    ),
  } as unknown as ConfigService;
  const logger = {
    setContext: vi.fn(),
    debug,
    error,
  } as unknown as PinoLogger;

  return {
    service: new EmailService(provider, configService, logger),
    send,
    debug,
    error,
  };
}

describe('EmailService.sendEmailVerification', () => {
  it('renders a verification link from configured values and calls the provider', async () => {
    const harness = createHarness();

    await harness.service.sendEmailVerification({
      userId: 'user-id',
      email: 'buyer@example.test',
      token,
    });

    expect(harness.send).toHaveBeenCalledTimes(1);
    const message = harness.send.mock.calls[0][0] as EmailMessage;

    expect(message.to).toEqual({ email: 'buyer@example.test' });
    expect(message.tags).toEqual(['email-verification']);
    expect(message.text).toContain('https://app.example.test/auth/verify-email');
    expect(message.text).toContain(token);
    expect(message.html).toContain(token);
    expect(harness.error).not.toHaveBeenCalled();
  });

  it('logs only allow-listed metadata and swallows a provider failure', async () => {
    const harness = createHarness();
    harness.send.mockRejectedValueOnce(
      new EmailDeliveryError({ provider: 'brevo', status: 429, attemptCount: 3 }),
    );

    await expect(
      harness.service.sendEmailVerification({
        userId: 'user-id',
        email: 'buyer@example.test',
        token,
      }),
    ).resolves.toBeUndefined();

    expect(harness.error).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(harness.error.mock.calls[0]);

    expect(log).toContain('email.delivery_failed');
    expect(log).toContain('brevo');
    expect(log).toContain('429');
    expect(log).toContain('email-verification');
    expect(log).toContain('user-id');
    expect(log).toContain('3');
    expect(log).not.toContain(token);
    expect(log).not.toContain('verify-email?token');
    expect(log).not.toContain(apiKey);
  });

  it('uses the configured provider name for an unexpected failure', async () => {
    const harness = createHarness('console');
    harness.send.mockRejectedValueOnce(new Error('unexpected'));

    await harness.service.sendEmailVerification({
      userId: 'user-id',
      email: 'buyer@example.test',
      token,
    });

    expect(harness.error.mock.calls[0][0]).toMatchObject({
      provider: 'console',
      attemptCount: 1,
    });
  });
});

describe('EmailService.sendPasswordReset', () => {
  it('renders a reset link from configured values and calls the provider', async () => {
    const harness = createHarness();

    await harness.service.sendPasswordReset({
      userId: 'user-id',
      email: 'buyer@example.test',
      token,
    });

    expect(harness.send).toHaveBeenCalledTimes(1);
    const message = harness.send.mock.calls[0][0] as EmailMessage;

    expect(message.to).toEqual({ email: 'buyer@example.test' });
    expect(message.tags).toEqual(['password-reset']);
    expect(message.text).toContain('https://app.example.test/auth/reset-password');
    expect(message.text).toContain(token);
    expect(message.html).toContain(token);
    expect(harness.error).not.toHaveBeenCalled();
  });

  it('logs only allow-listed metadata and swallows a provider failure', async () => {
    const harness = createHarness();
    harness.send.mockRejectedValueOnce(
      new EmailDeliveryError({ provider: 'brevo', status: 429, attemptCount: 3 }),
    );

    await expect(
      harness.service.sendPasswordReset({
        userId: 'user-id',
        email: 'buyer@example.test',
        token,
      }),
    ).resolves.toBeUndefined();

    expect(harness.error).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(harness.error.mock.calls[0]);

    expect(log).toContain('email.delivery_failed');
    expect(log).toContain('brevo');
    expect(log).toContain('429');
    expect(log).toContain('password-reset');
    expect(log).toContain('user-id');
    expect(log).toContain('3');
    expect(log).not.toContain(token);
    expect(log).not.toContain('reset-password?token');
    expect(log).not.toContain(apiKey);
  });
});

describe('EmailService.sendNotification', () => {
  it('renders a notification email and calls the provider', async () => {
    const harness = createHarness();

    await harness.service.sendNotification({
      userId: 'user-id',
      email: 'buyer@example.test',
      title: 'New message',
      body: 'You have a new message.',
    });

    expect(harness.send).toHaveBeenCalledTimes(1);
    const message = harness.send.mock.calls[0][0] as EmailMessage;

    expect(message.to).toEqual({ email: 'buyer@example.test' });
    expect(message.tags).toEqual(['notification']);
    expect(message.subject).toContain('New message');
    expect(message.text).toContain('You have a new message.');
    expect(message.html).toContain('You have a new message.');
    expect(harness.error).not.toHaveBeenCalled();
  });

  it('swallows a provider failure without throwing', async () => {
    const harness = createHarness();
    harness.send.mockRejectedValueOnce(
      new EmailDeliveryError({ provider: 'brevo', status: 500, attemptCount: 2 }),
    );

    await expect(
      harness.service.sendNotification({
        userId: 'user-id',
        email: 'buyer@example.test',
        title: 'New message',
        body: 'You have a new message.',
      }),
    ).resolves.toBeUndefined();

    expect(harness.error).toHaveBeenCalledTimes(1);
    const log = JSON.stringify(harness.error.mock.calls[0]);

    expect(log).toContain('notification');
    expect(log).toContain('500');
    expect(log).toContain('2');
  });
});
