import type { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import { AuthTokenService, createOpaqueToken, hashToken } from './auth-token.service.js';

describe('AuthTokenService', () => {
  const configService = {
    getOrThrow: vi.fn().mockReturnValue({ emailVerificationTtlHours: 24 }),
  } as unknown as ConfigService;

  it('creates a 32-byte base64url token and its SHA-256 hex hash', () => {
    const token = createOpaqueToken();
    const hash = hashToken(token);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
  });

  it('persists exactly one EMAIL_VERIFICATION token with the configured TTL', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'token-id' });
    const tx = { authToken: { create } } as unknown as Prisma.TransactionClient;
    const service = new AuthTokenService(configService);
    const before = Date.now();

    const result = await service.issueEmailVerification('user-id', tx);

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-id',
        type: 'EMAIL_VERIFICATION',
        tokenHash: result.tokenHash,
      }),
    });
    expect(result.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 60 * 60_000);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60_000);
  });
});
