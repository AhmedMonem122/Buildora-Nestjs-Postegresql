import { createHmac } from 'node:crypto';
import { HttpException, HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { hashToken } from '../../modules/auth/auth-token.service.js';
import {
  AUTH_LOGOUT_RATE_LIMITS,
  AUTH_REFRESH_RATE_LIMITS,
  AUTH_REGISTER_RATE_LIMITS,
  AUTH_RESEND_VERIFICATION_RATE_LIMITS,
  AUTH_VERIFY_EMAIL_RATE_LIMITS,
} from '../constants/auth.constants.js';
import {
  FAIL_CLOSED_RATE_LIMIT_METADATA_KEY,
  RATE_LIMIT_METADATA_KEY,
  RATE_LIMIT_TARGETS_METADATA_KEY,
  SKIP_RATE_LIMIT_METADATA_KEY,
  type RateLimitTarget,
} from './rate-limit.decorator.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitService } from './rate-limit.service.js';

class TestController {
  handler(): void {
    // Route body is irrelevant; the guard inspects the method metadata.
  }
}

function routeHandler(): void {
  // Stand-in for the controller method so tests can inspect its name.
}

interface ResponseMock {
  setHeader: (name: string, value: string) => void;
}

function createContext(
  type: 'http' | 'rpc',
  response: ResponseMock,
  body: Record<string, unknown> = {},
  user?: AuthenticatedUser,
): ExecutionContext {
  const request = {
    ip: '203.0.113.7',
    socket: { remoteAddress: '203.0.113.7' },
    body,
    ...(user ? { user } : {}),
  };

  return {
    getType: () => type,
    getHandler: () => routeHandler,
    getClass: () => TestController,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
}

interface GuardHarness {
  guard: RateLimitGuard;
  store: RateLimitService;
  consume: ReturnType<typeof vi.spyOn>;
  prisma: { sessionToken: { findUnique: ReturnType<typeof vi.fn> } };
}

function createGuard(metadata: Record<string, unknown> = {}): GuardHarness {
  const reflector = {
    getAllAndOverride: vi.fn((key: string) => metadata[key]),
  } as unknown as Reflector;
  const configService = {
    getOrThrow: vi.fn((key: string) =>
      key === 'auth'
        ? {
            rateLimitHashSecret: 'test-only-rate-limit-secret-32-chars',
            refreshCookie: { enabled: false, name: 'buildora_refresh' },
          }
        : { windowMs: 60_000, max: 2 },
    ),
  } as unknown as ConfigService;
  const prisma = {
    sessionToken: {
      findUnique: vi.fn().mockResolvedValue(undefined),
    },
  };
  const store = new RateLimitService();
  const consume = vi.spyOn(store, 'consume');

  return {
    guard: new RateLimitGuard(reflector, store, configService, prisma as never),
    store,
    consume,
    prisma,
  };
}

describe('RateLimitGuard', () => {
  it('allows a request inside the budget and exposes the limit headers', async () => {
    const { guard } = createGuard();
    const response = { setHeader: vi.fn() };

    await expect(guard.canActivate(createContext('http', response))).resolves.toBe(true);
    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Limit', '2');
    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Remaining', '1');
    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Reset', '60');
  });

  it('rejects requests over the budget with 429 and Retry-After', async () => {
    const { guard } = createGuard();
    const response = { setHeader: vi.fn() };
    const context = createContext('http', response);

    await guard.canActivate(context);
    await guard.canActivate(context);

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(HttpException);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '60');
    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Remaining', '0');
  });

  it('hashes counter subjects instead of storing raw IP addresses', async () => {
    const { guard, consume } = createGuard();
    const response = { setHeader: vi.fn() };

    await guard.canActivate(createContext('http', response));

    const key = consume.mock.calls[0][0];

    expect(key).toMatch(/^route:TestController\.routeHandler:60000:[0-9a-f]{64}$/);
    expect(key).not.toContain('203.0.113.7');
  });

  it('skips the limiter when the route opts out', async () => {
    const { guard, consume } = createGuard({ [SKIP_RATE_LIMIT_METADATA_KEY]: true });

    await expect(guard.canActivate(createContext('http', { setHeader: vi.fn() }))).resolves.toBe(
      true,
    );
    expect(consume).not.toHaveBeenCalled();
  });

  it('uses the route-level override instead of the global budget', async () => {
    const { guard } = createGuard({
      [RATE_LIMIT_METADATA_KEY]: { limit: 1, windowMs: 1_000 },
    });
    const response = { setHeader: vi.fn() };
    const context = createContext('http', response);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(HttpException);
    expect(response.setHeader).toHaveBeenCalledWith('RateLimit-Limit', '1');
  });

  it('applies several cumulative targets with canonical-email subjects', async () => {
    const targets: readonly RateLimitTarget[] = [
      { scope: 'login-ip', subject: 'ip', limit: 10, windowMs: 900_000 },
      { scope: 'login-email', subject: 'body.email', limit: 2, windowMs: 900_000 },
    ];
    const { guard, consume } = createGuard({ [RATE_LIMIT_TARGETS_METADATA_KEY]: targets });
    const response = { setHeader: vi.fn() };
    const context = createContext('http', response, { email: 'Buyer@Example.com' });

    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(HttpException);

    const keys = consume.mock.calls.map((call: [string, number, number, number?]) => call[0]);

    expect(keys).toEqual([
      expect.stringMatching(/^login-ip:900000:[0-9a-f]{64}$/),
      expect.stringMatching(/^login-email:900000:[0-9a-f]{64}$/),
      expect.stringMatching(/^login-ip:900000:[0-9a-f]{64}$/),
      expect.stringMatching(/^login-email:900000:[0-9a-f]{64}$/),
      expect.stringMatching(/^login-ip:900000:[0-9a-f]{64}$/),
      expect.stringMatching(/^login-email:900000:[0-9a-f]{64}$/),
    ]);
    expect(keys[1]).toBe(keys[3]);
    expect(keys[1]).toBe(keys[5]);
  });

  it('keys the session counter by session id across rotated refresh tokens', async () => {
    const targets: readonly RateLimitTarget[] = [
      { scope: 'refresh-session', subject: 'session-token', limit: 2, windowMs: 60_000 },
    ];
    const { guard, consume, prisma } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: targets,
    });
    prisma.sessionToken.findUnique.mockResolvedValue({ sessionId: 'session-1' });

    const firstToken = 'a'.repeat(43);
    const replacementToken = 'b'.repeat(43);

    await guard.canActivate(
      createContext('http', { setHeader: vi.fn() }, { refreshToken: firstToken }),
    );
    await guard.canActivate(
      createContext('http', { setHeader: vi.fn() }, { refreshToken: replacementToken }),
    );

    const keys = consume.mock.calls.map((call: [string, number, number, number?]) => call[0]);

    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toMatch(/^refresh-session:60000:[0-9a-f]{64}$/);
    expect(prisma.sessionToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: hashToken(firstToken) },
      select: { sessionId: true },
    });
  });

  it('applies the cumulative 30/min refresh limits to IP and session', async () => {
    const { guard, consume, prisma } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_REFRESH_RATE_LIMITS,
    });
    prisma.sessionToken.findUnique.mockResolvedValue({ sessionId: 'session-1' });

    await guard.canActivate(
      createContext('http', { setHeader: vi.fn() }, { refreshToken: 'a'.repeat(43) }),
    );

    expect(consume).toHaveBeenCalledTimes(2);

    const counters = consume.mock.calls
      .map((call: [string, number, number]) => ({
        scope: call[0].split(':')[0],
        limit: call[1],
        windowMs: call[2],
      }))
      .sort((left: { scope: string }, right: { scope: string }) =>
        left.scope.localeCompare(right.scope),
      );

    expect(counters).toEqual([
      { scope: 'refresh-ip', limit: 30, windowMs: 60_000 },
      { scope: 'refresh-session', limit: 30, windowMs: 60_000 },
    ]);
  });

  it('applies the cumulative 30/min logout limits to IP and verified user', async () => {
    const { guard, consume } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_LOGOUT_RATE_LIMITS,
    });
    const user: AuthenticatedUser = {
      userId: 'user-id',
      sessionId: 'session-id',
    };

    await guard.canActivate(
      createContext(
        'http',
        { setHeader: vi.fn() },
        { userId: 'spoofed-user', sessionId: 'spoofed-session' },
        user,
      ),
    );

    expect(consume).toHaveBeenCalledTimes(2);

    const keys = consume.mock.calls.map((call: [string, number, number]) => call[0]);

    const expectedUserKey = `logout-user:60000:${createHmac(
      'sha256',
      'test-only-rate-limit-secret-32-chars',
    )
      .update('user-id')
      .digest('hex')}`;

    expect(keys.some((key: string) => key.startsWith('logout-ip:60000:'))).toBe(true);
    expect(keys).toContain(expectedUserKey);
    expect(consume.mock.calls.every((call: [string, number]) => call[1] === 30)).toBe(true);
  });

  it('limits resend to 3 per 15 minutes by verified user only', async () => {
    const { guard, consume } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_RESEND_VERIFICATION_RATE_LIMITS,
      [FAIL_CLOSED_RATE_LIMIT_METADATA_KEY]: true,
    });
    const user: AuthenticatedUser = {
      userId: 'user-id',
      sessionId: 'session-id',
    };

    await guard.canActivate(
      createContext(
        'http',
        { setHeader: vi.fn() },
        { email: 'Buyer@Example.com', userId: 'spoofed-user' },
        user,
      ),
    );

    expect(consume).toHaveBeenCalledTimes(1);

    const key = consume.mock.calls[0][0] as string;
    const expectedHash = createHmac('sha256', 'test-only-rate-limit-secret-32-chars')
      .update('user-id')
      .digest('hex');

    expect(key).toBe(`resend-verification-user:900000:${expectedHash}`);
    expect(consume.mock.calls[0][1]).toBe(3);
    expect(key).not.toContain('spoofed-user');
    expect(key).not.toContain('203.0.113.7');
    expect(key).not.toContain('Buyer@Example.com');
  });

  it('applies the cumulative registration limits to the same IP', async () => {
    const { guard, consume } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_REGISTER_RATE_LIMITS,
    });

    await guard.canActivate(createContext('http', { setHeader: vi.fn() }));

    const counters = consume.mock.calls.map((call: [string, number, number]) => ({
      scope: call[0].split(':')[0],
      limit: call[1],
      windowMs: call[2],
    }));

    expect(counters).toEqual([
      { scope: 'register-ip', limit: 5, windowMs: 900_000 },
      { scope: 'register-ip-day', limit: 20, windowMs: 86_400_000 },
    ]);
  });

  it('keys verification attempts by token hash and never by raw token', async () => {
    const { guard, consume } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_VERIFY_EMAIL_RATE_LIMITS,
    });
    const token = 'c'.repeat(43);

    await guard.canActivate(createContext('http', { setHeader: vi.fn() }, { token }));

    const keys = consume.mock.calls.map((call: [string]) => call[0]);
    const expectedHash = createHmac('sha256', 'test-only-rate-limit-secret-32-chars')
      .update(hashToken(token))
      .digest('hex');

    expect(keys).toContain(`verify-email-token:900000:${expectedHash}`);
    expect(keys.some((key: string) => key.includes(token))).toBe(false);
    expect(consume.mock.calls.every((call: [string, number]) => call[1] === 10)).toBe(true);
  });

  it('groups malformed verification tokens under one inert subject', async () => {
    const { guard, consume } = createGuard({
      [RATE_LIMIT_TARGETS_METADATA_KEY]: AUTH_VERIFY_EMAIL_RATE_LIMITS,
    });

    await guard.canActivate(createContext('http', { setHeader: vi.fn() }, { token: 'short' }));
    await guard.canActivate(createContext('http', { setHeader: vi.fn() }, { token: 42 }));

    const keys = consume.mock.calls.map((call: [string]) => call[0]);
    const expectedHash = createHmac('sha256', 'test-only-rate-limit-secret-32-chars')
      .update('invalid-token')
      .digest('hex');

    expect(keys.filter((key: string) => key.includes(expectedHash))).toHaveLength(2);
  });

  it('fails closed with 503 on credential routes when the store throws', async () => {
    const { guard, store } = createGuard({
      [FAIL_CLOSED_RATE_LIMIT_METADATA_KEY]: true,
    });
    vi.spyOn(store, 'consume').mockImplementation(() => {
      throw new Error('store down');
    });

    let error: unknown;
    try {
      await guard.canActivate(createContext('http', { setHeader: vi.fn() }));
    } catch (caught: unknown) {
      error = caught;
    }

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });

  it('fails open on non-credential routes when the store throws', async () => {
    const { guard, store } = createGuard();
    vi.spyOn(store, 'consume').mockImplementation(() => {
      throw new Error('store down');
    });

    await expect(guard.canActivate(createContext('http', { setHeader: vi.fn() }))).resolves.toBe(
      true,
    );
  });

  it('ignores non-HTTP execution contexts', async () => {
    const { guard, consume } = createGuard();

    await expect(guard.canActivate(createContext('rpc', { setHeader: vi.fn() }))).resolves.toBe(
      true,
    );
    expect(consume).not.toHaveBeenCalled();
  });
});
