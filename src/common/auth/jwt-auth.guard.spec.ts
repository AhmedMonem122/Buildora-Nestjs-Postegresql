import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { SignJWT } from 'jose';
import { ERROR_CODES } from '../constants/error-codes.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ALLOW_REVOKED_SESSION_KEY } from './allow-revoked-session.decorator.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

const secret = 'test-only-jwt-secret-at-least-32-characters';
const issuer = 'buildora';
const audience = 'buildora-api';
const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';

class TestController {}

function routeHandler(): void {
  // Metadata target for the guard under test.
}

interface SessionRecord {
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date;
  absoluteExpiresAt: Date;
}

interface HarnessOptions {
  metadata?: Record<string, unknown>;
  controllerMetadata?: Record<string, unknown>;
  session?: SessionRecord | null;
  body?: Record<string, unknown>;
  authorization?: string;
}

interface Harness {
  guard: JwtAuthGuard;
  context: Parameters<JwtAuthGuard['canActivate']>[0];
  request: Record<string, unknown> & { user?: AuthenticatedUser };
  sessionFindUnique: ReturnType<typeof vi.fn>;
}

function activeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    userId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    absoluteExpiresAt: new Date(Date.now() + 3_600_000),
    ...overrides,
  };
}

async function signAccessToken(
  options: {
    sub?: string;
    sid?: string;
    expiresInSeconds?: number;
    issuer?: string;
  } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ sub: options.sub ?? userId, sid: options.sid ?? sessionId, typ: 'access' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(options.issuer ?? issuer)
    .setAudience(audience)
    .setIssuedAt(now)
    .setExpirationTime(now + (options.expiresInSeconds ?? 900))
    .sign(new TextEncoder().encode(secret));
}

function createHarness(options: HarnessOptions = {}): Harness {
  Reflect.defineMetadata(ALLOW_REVOKED_SESSION_KEY, undefined, routeHandler);
  Reflect.defineMetadata(IS_PUBLIC_KEY, undefined, routeHandler);

  for (const [key, value] of Object.entries(options.metadata ?? {})) {
    Reflect.defineMetadata(key, value, routeHandler);
  }

  for (const [key, value] of Object.entries(options.controllerMetadata ?? {})) {
    Reflect.defineMetadata(key, value, TestController);
  }

  const configService = {
    getOrThrow: vi.fn().mockReturnValue({ secret, issuer, audience }),
  } as unknown as ConfigService;
  const sessionFindUnique = vi
    .fn()
    .mockResolvedValue(options.session === undefined ? activeSession() : options.session);
  const prisma = { session: { findUnique: sessionFindUnique } } as unknown as PrismaService;
  const request = {
    headers: options.authorization ? { authorization: options.authorization } : {},
    body: options.body ?? {},
  } as Harness['request'];

  const context = {
    getType: () => 'http',
    getHandler: () => routeHandler,
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as Parameters<JwtAuthGuard['canActivate']>[0];

  return {
    guard: new JwtAuthGuard(configService, prisma, new Reflector()),
    context,
    request,
    sessionFindUnique,
  };
}

describe('JwtAuthGuard', () => {
  it('accepts a verified access token and stores only the verified identity', async () => {
    const token = await signAccessToken();
    const harness = createHarness({
      authorization: `Bearer ${token}`,
      body: { userId: 'attacker', sessionId: 'other-session' },
    });

    await expect(harness.guard.canActivate(harness.context)).resolves.toBe(true);
    expect(harness.request.user).toEqual({ userId, sessionId });
  });

  it('rejects a missing or malformed Bearer token before any session lookup', async () => {
    for (const authorization of [undefined, 'Bearer', 'Basic abc', 'Bearer not-a-jwt']) {
      const harness = createHarness({ authorization });

      await expect(harness.guard.canActivate(harness.context)).rejects.toMatchObject({
        response: { code: ERROR_CODES.INVALID_ACCESS_TOKEN },
      });
      expect(harness.sessionFindUnique).not.toHaveBeenCalled();
    }
  });

  it('rejects wrong signature, issuer, and missing claims as invalid', async () => {
    const wrongSecret = await new SignJWT({ sub: userId, sid: sessionId, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setExpirationTime(Math.floor(Date.now() / 1000) + 900)
      .sign(new TextEncoder().encode('another-test-secret-at-least-32-characters'));
    const wrongIssuer = await signAccessToken({ issuer: 'other-issuer' });
    const missingClaim = await new SignJWT({ sub: userId, typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setExpirationTime(Math.floor(Date.now() / 1000) + 900)
      .sign(new TextEncoder().encode(secret));

    for (const token of [wrongSecret, wrongIssuer, missingClaim]) {
      const harness = createHarness({ authorization: `Bearer ${token}` });

      await expect(harness.guard.canActivate(harness.context)).rejects.toMatchObject({
        response: { code: ERROR_CODES.INVALID_ACCESS_TOKEN },
      });
      expect(harness.sessionFindUnique).not.toHaveBeenCalled();
    }
  });

  it('distinguishes an expired access token from an invalid signature', async () => {
    const token = await signAccessToken({ expiresInSeconds: -10 });
    const harness = createHarness({ authorization: `Bearer ${token}` });

    await expect(harness.guard.canActivate(harness.context)).rejects.toMatchObject({
      response: { code: ERROR_CODES.ACCESS_TOKEN_EXPIRED },
    });
    expect(harness.sessionFindUnique).not.toHaveBeenCalled();
  });

  it('rejects a missing or mismatched session as SESSION_REVOKED', async () => {
    const token = await signAccessToken();

    for (const session of [null, activeSession({ userId: 'different-user' })]) {
      const harness = createHarness({ authorization: `Bearer ${token}`, session });

      await expect(harness.guard.canActivate(harness.context)).rejects.toMatchObject({
        response: { code: ERROR_CODES.SESSION_REVOKED },
      });
      expect(harness.request.user).toBeUndefined();
    }
  });

  it('keeps every protected route strict for revoked and expired sessions', async () => {
    const token = await signAccessToken();

    for (const session of [
      activeSession({ revokedAt: new Date() }),
      activeSession({ expiresAt: new Date(Date.now() - 1_000) }),
      activeSession({ absoluteExpiresAt: new Date(Date.now() - 1_000) }),
    ]) {
      const harness = createHarness({ authorization: `Bearer ${token}`, session });
      const expected =
        session.revokedAt !== null ? ERROR_CODES.SESSION_REVOKED : ERROR_CODES.SESSION_EXPIRED;

      await expect(harness.guard.canActivate(harness.context)).rejects.toMatchObject({
        response: { code: expected },
      });
      expect(harness.request.user).toBeUndefined();
    }
  });

  it('reads the relaxed marker from handler metadata only and admits logout', async () => {
    const token = await signAccessToken();

    const classOnly = createHarness({
      authorization: `Bearer ${token}`,
      controllerMetadata: { [ALLOW_REVOKED_SESSION_KEY]: true },
      session: activeSession({ revokedAt: new Date() }),
    });
    await expect(classOnly.guard.canActivate(classOnly.context)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });

    const relaxed = createHarness({
      authorization: `Bearer ${token}`,
      metadata: { [ALLOW_REVOKED_SESSION_KEY]: true },
      session: activeSession({ revokedAt: new Date() }),
    });
    await expect(relaxed.guard.canActivate(relaxed.context)).resolves.toBe(true);
    expect(relaxed.request.user).toEqual({ userId, sessionId });

    const expired = createHarness({
      authorization: `Bearer ${token}`,
      metadata: { [ALLOW_REVOKED_SESSION_KEY]: true },
      session: activeSession({ expiresAt: new Date(Date.now() - 1_000) }),
    });
    await expect(expired.guard.canActivate(expired.context)).resolves.toBe(true);
  });

  it('still requires JWT verification and a session row on the relaxed path', async () => {
    const missingSession = createHarness({
      authorization: `Bearer ${await signAccessToken()}`,
      metadata: { [ALLOW_REVOKED_SESSION_KEY]: true },
      session: null,
    });
    await expect(missingSession.guard.canActivate(missingSession.context)).rejects.toMatchObject({
      response: { code: ERROR_CODES.SESSION_REVOKED },
    });

    const badToken = createHarness({
      authorization: 'Bearer invalid',
      metadata: { [ALLOW_REVOKED_SESSION_KEY]: true },
    });
    await expect(badToken.guard.canActivate(badToken.context)).rejects.toMatchObject({
      response: { code: ERROR_CODES.INVALID_ACCESS_TOKEN },
    });
    expect(badToken.sessionFindUnique).not.toHaveBeenCalled();
  });

  it('skips public routes without touching credentials', async () => {
    const harness = createHarness({
      metadata: { [IS_PUBLIC_KEY]: true },
      authorization: 'Bearer invalid',
    });

    await expect(harness.guard.canActivate(harness.context)).resolves.toBe(true);
    expect(harness.sessionFindUnique).not.toHaveBeenCalled();
    expect(harness.request.user).toBeUndefined();
  });
});
