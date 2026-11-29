import type { ConfigService } from '@nestjs/config';
import { jwtVerify } from 'jose';
import { AccessTokenService } from './access-token.service.js';

const secret = 'test-only-jwt-secret-at-least-32-characters';

function createService(): AccessTokenService {
  const configService = {
    getOrThrow: vi.fn().mockReturnValue({
      secret,
      issuer: 'buildora',
      audience: 'buildora-api',
      accessTokenTtlSeconds: 900,
    }),
  } as unknown as ConfigService;

  return new AccessTokenService(configService);
}

describe('AccessTokenService', () => {
  it('signs an HS256 access JWT with only the allowed claims', async () => {
    const issued = await createService().issue('user-id', 'session-id');

    const { payload, protectedHeader } = await jwtVerify(
      issued.token,
      new TextEncoder().encode(secret),
      { issuer: 'buildora', audience: 'buildora-api' },
    );

    expect(protectedHeader.alg).toBe('HS256');
    expect(payload).toMatchObject({
      sub: 'user-id',
      sid: 'session-id',
      typ: 'access',
      iss: 'buildora',
      aud: 'buildora-api',
    });
    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'sid', 'sub', 'typ']);
    expect(payload.exp).toBe((payload.iat as number) + 900);
    expect(issued.expiresIn).toBe(900);
  });

  it('does not include authorization or tenant claims', async () => {
    const issued = await createService().issue('user-id', 'session-id');
    const { payload } = await jwtVerify(issued.token, new TextEncoder().encode(secret));

    expect(payload).not.toHaveProperty('roles');
    expect(payload).not.toHaveProperty('permissions');
    expect(payload).not.toHaveProperty('vendorId');
    expect(payload).not.toHaveProperty('tenantId');
  });
});
