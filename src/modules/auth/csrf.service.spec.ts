import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { CsrfService } from './csrf.service.js';

const secret = 'test-only-csrf-secret-at-least-32-characters';

function createService(): CsrfService {
  const configService = {
    getOrThrow: vi.fn().mockReturnValue({ csrfSecret: secret }),
  } as unknown as ConfigService;

  return new CsrfService(configService);
}

describe('CsrfService', () => {
  it('derives a session-bound HMAC token that changes with the refresh token id', () => {
    const service = createService();
    const first = service.derive('session-id', 'token-1');

    expect(first).toBe(
      createHmac('sha256', secret).update('session-id.token-1').digest('base64url'),
    );
    expect(service.derive('session-id', 'token-1')).toBe(first);
    expect(service.derive('session-id', 'token-2')).not.toBe(first);
    expect(service.derive('other-session', 'token-1')).not.toBe(first);
  });

  it('verifies the derived token in constant time', () => {
    const service = createService();
    const token = service.derive('session-id', 'token-1');

    expect(service.verify('session-id', 'token-1', token)).toBe(true);
    expect(service.verify('session-id', 'token-1', `${token}x`)).toBe(false);
    expect(service.verify('session-id', 'token-2', token)).toBe(false);
  });

  it('refuses to issue a token without a configured secret', () => {
    const configService = {
      getOrThrow: vi.fn().mockReturnValue({}),
    } as unknown as ConfigService;

    expect(() => new CsrfService(configService).derive('session-id', 'token-id')).toThrow(
      /AUTH_CSRF_SECRET/,
    );
  });
});
