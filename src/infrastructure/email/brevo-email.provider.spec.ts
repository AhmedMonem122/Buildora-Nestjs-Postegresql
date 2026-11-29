import { BrevoEmailProvider, type BrevoEmailProviderConfig } from './brevo-email.provider.js';
import { EmailDeliveryError } from './email-delivery.error.js';
import type { EmailMessage } from './email.provider.js';

const token = 'a'.repeat(43);
const apiKey = 'test-only-brevo-key';

const config: BrevoEmailProviderConfig = {
  apiKey,
  fromAddress: 'no-reply@example.test',
  fromName: 'Buildora',
  timeoutMs: 5000,
  retryAttempts: 2,
  retryBaseDelayMs: 100,
};

const message: EmailMessage = {
  to: { email: 'buyer@example.test', name: 'Buyer' },
  subject: 'Verify your Buildora email address',
  html: `<a href="https://app.test/auth/verify-email?token=${token}">Verify</a>`,
  text: `https://app.test/auth/verify-email?token=${token}`,
  tags: ['email-verification'],
};

function response(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}

describe('BrevoEmailProvider', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('posts the rendered message to the fixed Brevo endpoint', async () => {
    fetchMock.mockResolvedValue(response(202));

    await new BrevoEmailProvider(config).send(message);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect((init.headers as Record<string, string>)['api-key']).toBe(apiKey);
    expect(JSON.parse(init.body as string)).toMatchObject({
      sender: { email: config.fromAddress, name: config.fromName },
      to: [{ email: 'buyer@example.test', name: 'Buyer' }],
      subject: message.subject,
      tags: ['email-verification'],
    });
  });

  it('does not retry a non-retryable 4xx response', async () => {
    fetchMock.mockResolvedValue(response(401));

    const error = await new BrevoEmailProvider(config)
      .send(message)
      .catch((caught: unknown) => caught);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(EmailDeliveryError);
    expect(error).toMatchObject({ provider: 'brevo', status: 401, attemptCount: 1 });
  });

  it('retries a 429 response and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(response(429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(response(202));

    await new BrevoEmailProvider(config).send(message);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('exhausts the configured attempts on repeated 5xx responses', async () => {
    fetchMock.mockResolvedValue(response(500, { 'retry-after': '0' }));

    const error = await new BrevoEmailProvider(config)
      .send(message)
      .catch((caught: unknown) => caught);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(error).toMatchObject({ status: 500, attemptCount: 3 });
  });

  it('retries network failures', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('network reset'))
      .mockResolvedValueOnce(response(202));

    await new BrevoEmailProvider(config).send(message);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a timeout and preserves the abort signal', async () => {
    fetchMock
      .mockRejectedValueOnce(new DOMException('The operation was aborted.', 'TimeoutError'))
      .mockResolvedValueOnce(response(202));

    await new BrevoEmailProvider({ ...config, retryBaseDelayMs: 0 }).send(message);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.signal).toBeDefined();
  });

  it('caps Retry-After at ten seconds', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(response(429, { 'retry-after': '100' }))
      .mockResolvedValueOnce(response(202));

    const pending = new BrevoEmailProvider(config).send(message);

    await vi.advanceTimersByTimeAsync(10_000);
    await pending;

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
