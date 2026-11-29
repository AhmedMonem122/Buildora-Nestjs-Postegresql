import type { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { Session, SessionToken } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken } from './auth-token.service.js';
import type { AccessTokenService } from './access-token.service.js';
import { RefreshTokenService, TokenReuseDetectedException } from './refresh-token.service.js';
import type { SecurityEventRecorder } from './security-event.recorder.js';

type PersistedToken = SessionToken & { session: Session };

const rawToken = 'a'.repeat(43);
const oldTokenHash = hashToken(rawToken);
const createdAt = new Date('2026-11-29T12:00:00.000Z');

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-id',
    userId: 'user-id',
    expiresAt: new Date('2026-12-29T12:00:00.000Z'),
    absoluteExpiresAt: new Date('2027-02-27T12:00:00.000Z'),
    lastActiveAt: createdAt,
    revokedAt: null,
    revokedReason: null,
    ipAddress: null,
    userAgent: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function makeToken(
  overrides: Partial<SessionToken> = {},
  sessionOverrides: Partial<Session> = {},
): PersistedToken {
  return {
    id: 'token-id',
    sessionId: 'session-id',
    tokenHash: oldTokenHash,
    expiresAt: new Date('2026-12-29T12:00:00.000Z'),
    consumedAt: null,
    revokedAt: null,
    replacedByTokenId: null,
    createdAt,
    session: makeSession(sessionOverrides),
    ...overrides,
  };
}

interface HarnessOptions {
  cookieMode?: boolean;
  revokeAllSessionsOnReuse?: boolean;
  token?: PersistedToken | null;
  claimCount?: number;
  liveSessions?: Array<{ id: string }>;
}

type MockFn = ReturnType<typeof vi.fn>;

interface Harness {
  service: RefreshTokenService;
  prisma: {
    $transaction: MockFn;
    sessionToken: { findUnique: MockFn };
  };
  tx: {
    $queryRaw: MockFn;
    sessionToken: { findUnique: MockFn; create: MockFn; updateMany: MockFn };
    session: { findMany: MockFn; updateMany: MockFn; update: MockFn };
  };
  accessTokenService: { issue: MockFn };
  csrfService: { derive: MockFn; verify: MockFn };
  recorder: { recordRefreshTokenReuse: MockFn };
  configService: { getOrThrow: MockFn };
}

function createHarness(options: HarnessOptions = {}): Harness {
  const existingToken = options.token === undefined ? makeToken() : options.token;
  const outerFindUnique = vi.fn().mockResolvedValue(existingToken);
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'session-id' }]),
    sessionToken: {
      findUnique: vi.fn().mockResolvedValue(existingToken),
      create: vi
        .fn()
        .mockImplementation(({ data }) => Promise.resolve({ id: 'replacement-token-id', ...data })),
      updateMany: vi.fn().mockResolvedValue({ count: options.claimCount ?? 1 }),
    },
    session: {
      findMany: vi.fn().mockResolvedValue(options.liveSessions ?? []),
      updateMany: vi.fn().mockResolvedValue({ count: options.liveSessions?.length ?? 1 }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    $transaction: vi.fn().mockImplementation(async (callback) => callback(tx)),
    sessionToken: { findUnique: outerFindUnique },
  };
  const accessTokenService = {
    issue: vi.fn().mockResolvedValue({ token: 'issued-jwt', expiresIn: 900 }),
  };
  const csrfService = {
    derive: vi.fn().mockReturnValue('derived-csrf'),
    verify: vi.fn().mockReturnValue(true),
  };
  const recorder = { recordRefreshTokenReuse: vi.fn().mockResolvedValue(undefined) };
  const configService = {
    getOrThrow: vi.fn((key: string) =>
      key === 'auth'
        ? { refreshCookie: { enabled: options.cookieMode ?? true } }
        : {
            refreshIdleTtlDays: 30,
            absoluteTtlDays: 90,
            revokeAllSessionsOnReuse: options.revokeAllSessionsOnReuse ?? false,
          },
    ),
  };
  const service = new RefreshTokenService(
    prisma as unknown as PrismaService,
    accessTokenService as unknown as AccessTokenService,
    csrfService,
    recorder as unknown as SecurityEventRecorder,
    configService as unknown as ConfigService,
  );

  return { service, prisma, tx, accessTokenService, csrfService, recorder, configService };
}

function errorCode(error: unknown): unknown {
  if (typeof error !== 'object' || error === null || !('getResponse' in error)) {
    return undefined;
  }

  const response = (error as { getResponse: () => unknown }).getResponse();

  if (typeof response !== 'object' || response === null || !('code' in response)) {
    return undefined;
  }

  return response.code;
}

describe('RefreshTokenService', () => {
  it('rotates a valid token under the session lock and issues cookie-mode credentials', async () => {
    const h = createHarness();

    const result = await h.service.rotate(rawToken, {
      ipAddress: '203.0.113.7',
      userAgent: 'refresh-agent',
    });

    expect(result).toMatchObject({
      accessToken: 'issued-jwt',
      csrfToken: 'derived-csrf',
      expiresIn: 900,
    });
    // The service returns the token to the controller for cookie transport;
    // response-body filtering is verified by the endpoint tests.
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(h.tx.sessionToken.create).toHaveBeenCalledTimes(1);
    expect(h.tx.sessionToken.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'token-id',
        consumedAt: null,
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      data: { consumedAt: expect.any(Date), replacedByTokenId: 'replacement-token-id' },
    });
    expect(h.tx.session.update).toHaveBeenCalledWith({
      where: { id: 'session-id' },
      data: { expiresAt: expect.any(Date), lastActiveAt: expect.any(Date) },
    });
    expect(h.accessTokenService.issue).toHaveBeenCalledWith('user-id', 'session-id');
    expect(h.csrfService.derive).toHaveBeenCalledWith('session-id', 'replacement-token-id');
    expect(h.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
  });

  it('persists only a new hash and returns the replacement token in body mode', async () => {
    const h = createHarness({ cookieMode: false });

    const result = await h.service.rotate(rawToken);

    const persistedHash = h.tx.sessionToken.create.mock.calls[0][0].data.tokenHash;

    expect(result.refreshToken).toEqual(expect.any(String));
    expect(result).not.toHaveProperty('csrfToken');
    expect(hashToken(result.refreshToken)).toBe(persistedHash);
    expect(persistedHash).not.toBe(oldTokenHash);
    expect(h.tx.sessionToken.create).toHaveBeenCalledTimes(1);
  });

  it('caps the sliding expiry at the immutable absolute deadline', async () => {
    const absoluteExpiresAt = new Date(Date.now() + 60_000);
    const h = createHarness({ token: makeToken({}, { absoluteExpiresAt }) });

    await h.service.rotate(rawToken);

    const tokenExpiry = h.tx.sessionToken.create.mock.calls[0][0].data.expiresAt as Date;
    const sessionUpdate = h.tx.session.update.mock.calls[0][0].data as Record<string, unknown>;

    expect(tokenExpiry.getTime()).toBe(absoluteExpiresAt.getTime());
    expect(sessionUpdate.expiresAt).toEqual(absoluteExpiresAt);
    expect(sessionUpdate).not.toHaveProperty('absoluteExpiresAt');
  });

  it('rejects a missing or malformed refresh token without issuing credentials', async () => {
    for (const presented of ['', 'not-a-token', 'x'.repeat(44)]) {
      const h = createHarness();

      await expect(h.service.rotate(presented)).rejects.toMatchObject({
        response: { code: ERROR_CODES.INVALID_REFRESH_TOKEN },
      });
      expect(h.prisma.sessionToken.findUnique).not.toHaveBeenCalled();
      expect(h.accessTokenService.issue).not.toHaveBeenCalled();
    }
  });

  it('rejects an unknown token hash', async () => {
    const h = createHarness({ token: null });

    await expect(h.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.INVALID_REFRESH_TOKEN },
    });
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an expired token or expired session as SESSION_EXPIRED', async () => {
    const expiredToken = createHarness({
      token: makeToken({ expiresAt: new Date(Date.now() - 1_000) }),
    });
    const expiredSession = createHarness({
      token: makeToken({}, { expiresAt: new Date(Date.now() - 1_000) }),
    });

    await expect(expiredToken.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_EXPIRED },
    });
    await expect(expiredSession.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_EXPIRED },
    });
    expect(expiredToken.prisma.$transaction).not.toHaveBeenCalled();
    expect(expiredSession.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a revoked session or revoked-but-unconsumed token as SESSION_REVOKED', async () => {
    const revokedSession = createHarness({
      token: makeToken({}, { revokedAt: new Date(Date.now() - 1_000) }),
    });
    const revokedToken = createHarness({
      token: makeToken({ revokedAt: new Date(Date.now() - 1_000) }),
    });

    await expect(revokedSession.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });
    await expect(revokedToken.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });
    expect(revokedSession.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
    expect(revokedToken.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
  });

  it('applies reuse before revocation and expiry, even when all three flags are set', async () => {
    const h = createHarness({
      token: makeToken(
        {
          consumedAt: new Date(Date.now() - 1_000),
          revokedAt: new Date(Date.now() - 2_000),
          expiresAt: new Date(Date.now() - 3_000),
        },
        {
          revokedAt: new Date(Date.now() - 4_000),
          expiresAt: new Date(Date.now() - 5_000),
          absoluteExpiresAt: new Date(Date.now() - 6_000),
        },
      ),
    });

    await expect(h.service.rotate(rawToken)).rejects.toBeInstanceOf(TokenReuseDetectedException);

    expect(h.recorder.recordRefreshTokenReuse).toHaveBeenCalledTimes(1);
    expect(h.accessTokenService.issue).not.toHaveBeenCalled();
    expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('prefers revocation over expiry for an unconsumed revoked token', async () => {
    const h = createHarness({
      token: makeToken(
        { revokedAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() - 2_000) },
        { absoluteExpiresAt: new Date(Date.now() - 3_000) },
      ),
    });

    await expect(h.service.rotate(rawToken)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });
    expect(h.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
  });

  it('treats a consumed token as reuse, revokes its session, and issues no token', async () => {
    const consumedAt = new Date(Date.now() - 5_000);
    const h = createHarness({ token: makeToken({ consumedAt }) });

    await expect(h.service.rotate(rawToken)).rejects.toBeInstanceOf(TokenReuseDetectedException);

    expect(h.tx.session.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['session-id'] }, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'TOKEN_REUSE' },
    });
    expect(h.tx.sessionToken.updateMany).toHaveBeenCalledWith({
      where: {
        sessionId: { in: ['session-id'] },
        consumedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
    expect(h.recorder.recordRefreshTokenReuse).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-id',
        sessionId: 'session-id',
        revokedSessionCount: 1,
        consumedAgeMs: expect.any(Number),
      }),
    );
    expect(h.accessTokenService.issue).not.toHaveBeenCalled();
    expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
  });

  it('locks users before sessions and revokes every session for account-wide reuse', async () => {
    const h = createHarness({
      revokeAllSessionsOnReuse: true,
      token: makeToken({ consumedAt: new Date(Date.now() - 1_000) }),
      liveSessions: [{ id: 'session-1' }, { id: 'session-2' }],
    });

    await expect(
      h.service.rotate(rawToken, { ipAddress: '203.0.113.7', userAgent: 'reuse-agent' }),
    ).rejects.toBeInstanceOf(TokenReuseDetectedException);

    expect(h.tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(h.tx.session.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-id', revokedAt: null },
      select: { id: true },
    });
    expect(h.tx.session.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['session-1', 'session-2'] }, revokedAt: null },
      data: { revokedAt: expect.any(Date), revokedReason: 'TOKEN_REUSE' },
    });
    expect(h.recorder.recordRefreshTokenReuse).toHaveBeenCalledWith(
      expect.objectContaining({
        revokedSessionCount: 2,
        ipAddress: '203.0.113.7',
        userAgent: 'reuse-agent',
      }),
    );
  });

  it('classifies the loser of a concurrent claim as reuse after rolling back', async () => {
    const h = createHarness({ claimCount: 0 });
    h.prisma.sessionToken.findUnique
      .mockResolvedValueOnce(makeToken())
      .mockResolvedValueOnce(makeToken({ consumedAt: new Date(Date.now() - 1_000) }));

    await expect(h.service.rotate(rawToken)).rejects.toBeInstanceOf(TokenReuseDetectedException);

    expect(h.tx.sessionToken.create).toHaveBeenCalledTimes(1);
    expect(h.tx.session.update).not.toHaveBeenCalled();
    expect(h.recorder.recordRefreshTokenReuse).toHaveBeenCalledTimes(1);
    expect(h.accessTokenService.issue).not.toHaveBeenCalled();
  });

  it('returns only stable public error fields for invalid credentials', async () => {
    const h = createHarness({ token: null });
    const error = await h.service.rotate(rawToken).catch((caught: unknown) => caught);

    expect(errorCode(error)).toBe(ERROR_CODES.INVALID_REFRESH_TOKEN);
    expect(JSON.stringify((error as { getResponse: () => unknown }).getResponse())).not.toContain(
      rawToken,
    );
    expect(JSON.stringify((error as { getResponse: () => unknown }).getResponse())).not.toContain(
      oldTokenHash,
    );
  });

  describe('CSRF recovery', () => {
    it('derives the token from the owning session and current token id without writes', async () => {
      const h = createHarness();

      await expect(h.service.recoverCsrfToken(rawToken)).resolves.toBe('derived-csrf');

      expect(h.prisma.sessionToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: oldTokenHash },
        include: { session: true },
      });
      expect(h.csrfService.derive).toHaveBeenCalledWith('session-id', 'token-id');
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
      expect(h.tx.sessionToken.create).not.toHaveBeenCalled();
      expect(h.tx.sessionToken.updateMany).not.toHaveBeenCalled();
      expect(h.tx.session.update).not.toHaveBeenCalled();
      expect(h.tx.session.updateMany).not.toHaveBeenCalled();
      expect(h.accessTokenService.issue).not.toHaveBeenCalled();
      expect(h.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
    });

    it('maps every unusable token state to INVALID_REFRESH_TOKEN without deriving', async () => {
      const cases = [
        { label: 'unknown', presented: rawToken, h: createHarness({ token: null }) },
        {
          label: 'consumed',
          presented: rawToken,
          h: createHarness({ token: makeToken({ consumedAt: new Date(Date.now() - 1_000) }) }),
        },
        {
          label: 'revoked session',
          presented: rawToken,
          h: createHarness({
            token: makeToken({}, { revokedAt: new Date(Date.now() - 1_000) }),
          }),
        },
        {
          label: 'expired token',
          presented: rawToken,
          h: createHarness({ token: makeToken({ expiresAt: new Date(Date.now() - 1_000) }) }),
        },
      ];

      for (const { presented, h } of cases) {
        await expect(h.service.recoverCsrfToken(presented)).rejects.toMatchObject({
          response: { code: ERROR_CODES.INVALID_REFRESH_TOKEN },
        });
        expect(h.csrfService.derive).not.toHaveBeenCalled();
        expect(h.prisma.$transaction).not.toHaveBeenCalled();
        expect(h.recorder.recordRefreshTokenReuse).not.toHaveBeenCalled();
      }

      const malformed = createHarness();

      await expect(malformed.service.recoverCsrfToken('not-a-token')).rejects.toMatchObject({
        response: { code: ERROR_CODES.INVALID_REFRESH_TOKEN },
      });
      expect(malformed.prisma.sessionToken.findUnique).not.toHaveBeenCalled();
      expect(malformed.csrfService.derive).not.toHaveBeenCalled();
    });

    it('rejects recovery in body mode before reading any credential', async () => {
      const h = createHarness({ cookieMode: false });

      await expect(h.service.recoverCsrfToken(rawToken)).rejects.toMatchObject({
        response: { code: ERROR_CODES.INVALID_REFRESH_TOKEN },
      });
      expect(h.prisma.sessionToken.findUnique).not.toHaveBeenCalled();
      expect(h.csrfService.derive).not.toHaveBeenCalled();
    });
  });
});
