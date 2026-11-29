import type { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  AuthTokenService,
  createOpaqueToken,
  hashToken,
  isOpaqueToken,
} from './auth-token.service.js';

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

  it('returns the raw token once, persists only its hash, and revokes prior live tokens', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'token-id' });
    const revoke = vi.fn().mockResolvedValue({ count: 0 });
    const tx = { authToken: { create, updateMany: revoke } } as unknown as Prisma.TransactionClient;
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
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.tokenHash).toBe(hashToken(result.token));
    expect(JSON.stringify(create.mock.calls)).not.toContain(result.token);
    expect(revoke).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        type: 'EMAIL_VERIFICATION',
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[0]);
    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 60 * 60_000);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60_000);
  });

  it('recognizes only 32-byte base64url opaque tokens', () => {
    expect(isOpaqueToken('a'.repeat(43))).toBe(true);
    expect(isOpaqueToken('a'.repeat(42))).toBe(false);
    expect(isOpaqueToken('a'.repeat(43) + '=')).toBe(false);
    expect(isOpaqueToken(undefined)).toBe(false);
  });
});
