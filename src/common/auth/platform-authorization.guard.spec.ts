import { type ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '../constants/error-codes.js';
import { Public } from '../decorators/public.decorator.js';
import { RequirePlatformPermission } from '../decorators/require-platform-permission.decorator.js';
import {
  INVALID_PLATFORM_AUTHORIZATION_METADATA,
  PLATFORM_AUTHORIZATION_METADATA_KEY,
} from './platform-authorization.constants.js';
import { PlatformAuthorizationGuard } from './platform-authorization.guard.js';
import type { PlatformAuthorizationService } from './platform-authorization.service.js';
import type {
  PlatformAuthorizationContext,
  PlatformAuthorizationResult,
} from './platform-authorization.types.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';

const userId = '11111111-1111-4111-8111-111111111111';
const permissionKey = 'platform.catalog.manage';
const sessionId = '55555555-5555-4555-8555-555555555555';

type DenialOutcome = Exclude<
  PlatformAuthorizationResult['outcome'],
  'PERMISSION_GRANTED' | 'SERVICE_FAILURE'
>;

type Handler = (...args: never[]) => unknown;

class TestController {
  @RequirePlatformPermission('platform.catalog.manage')
  permission(): void {}
}

class UnknownPermissionController {
  @RequirePlatformPermission('platform.catalog.manage.extra')
  unknownPermission(): void {}
}

class NoMetadataController {
  noMetadata(): void {}
}

class PublicConflictController {
  @Public()
  @RequirePlatformPermission('platform.catalog.manage')
  conflict(): void {}
}

class MalformedMetadataController {
  malformed(): void {}
}

Reflect.defineMetadata(
  PLATFORM_AUTHORIZATION_METADATA_KEY,
  { kind: 'permission' },
  methodFor(MalformedMetadataController.prototype, 'malformed'),
);

class ConflictingMetadataController {
  conflict(): void {}
}

Reflect.defineMetadata(
  PLATFORM_AUTHORIZATION_METADATA_KEY,
  INVALID_PLATFORM_AUTHORIZATION_METADATA,
  methodFor(ConflictingMetadataController.prototype, 'conflict'),
);

@RequirePlatformPermission('platform.catalog.manage')
class CrossTargetConflictController {
  @RequirePlatformPermission('platform.catalog.manage.extra')
  conflict(): void {}
}

interface TestRequest {
  user?: AuthenticatedUser | Record<string, unknown> | null;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  headers?: Record<string, string>;
  platformAuthorization?: PlatformAuthorizationContext;
}

interface Harness {
  guard: PlatformAuthorizationGuard;
  authorizePermission: ReturnType<typeof vi.fn>;
}

function methodFor(target: object, name: string): Handler {
  const descriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(target, name);
  const value: unknown = descriptor?.value;

  if (typeof value !== 'function') {
    throw new Error(`Test method ${name} is missing.`);
  }

  return value as Handler;
}

function createHarness(): Harness {
  const authorizePermission = vi.fn();
  const authorization = { authorizePermission } as unknown as PlatformAuthorizationService;

  return {
    guard: new PlatformAuthorizationGuard(new Reflector(), authorization),
    authorizePermission,
  };
}

function granted(
  context: PlatformAuthorizationContext = { userId, permissionKey },
): PlatformAuthorizationResult {
  return { outcome: 'PERMISSION_GRANTED', context };
}

function denied(outcome: DenialOutcome): PlatformAuthorizationResult {
  return { outcome };
}

function failure(failure: 'DATABASE_UNAVAILABLE' | 'UNEXPECTED'): PlatformAuthorizationResult {
  return { outcome: 'SERVICE_FAILURE', failure };
}

function request(overrides: Partial<TestRequest> = {}): TestRequest {
  return {
    user: { userId, sessionId },
    body: {},
    query: {},
    headers: {},
    ...overrides,
  };
}

function context(handler: unknown, controller: unknown, req: TestRequest): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

async function captureError(promise: Promise<boolean>): Promise<HttpException | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error: unknown) {
    return error as HttpException;
  }
}

describe('PlatformAuthorizationGuard', () => {
  it('fails closed when a guarded route has no metadata', async () => {
    const harness = createHarness();

    await expect(
      harness.guard.canActivate(
        context(
          methodFor(NoMetadataController.prototype, 'noMetadata'),
          NoMetadataController,
          request(),
        ),
      ),
    ).rejects.toMatchObject({
      status: 500,
      response: { code: ERROR_CODES.INTERNAL_ERROR },
    });
    expect(harness.authorizePermission).not.toHaveBeenCalled();
  });

  it.each([
    [
      'malformed',
      methodFor(MalformedMetadataController.prototype, 'malformed'),
      MalformedMetadataController,
    ],
    [
      'conflicting',
      methodFor(ConflictingMetadataController.prototype, 'conflict'),
      ConflictingMetadataController,
    ],
    [
      'cross-target conflict',
      methodFor(CrossTargetConflictController.prototype, 'conflict'),
      CrossTargetConflictController,
    ],
  ])('fails closed on %s metadata', async (_label, handler, controller) => {
    const harness = createHarness();

    await expect(
      harness.guard.canActivate(context(handler, controller, request())),
    ).rejects.toMatchObject({
      status: 500,
      response: { code: ERROR_CODES.INTERNAL_ERROR },
    });
    expect(harness.authorizePermission).not.toHaveBeenCalled();
  });

  it('fails closed when platform metadata conflicts with @Public()', async () => {
    const harness = createHarness();

    await expect(
      harness.guard.canActivate(
        context(
          methodFor(PublicConflictController.prototype, 'conflict'),
          PublicConflictController,
          request(),
        ),
      ),
    ).rejects.toMatchObject({
      status: 500,
      response: { code: ERROR_CODES.INTERNAL_ERROR },
    });
    expect(harness.authorizePermission).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['missing sessionId', { userId }],
    ['non-string userId', { userId: 42, sessionId }],
  ] as const)('fails closed on %s authenticated identity', async (_label, user) => {
    const harness = createHarness();

    await expect(
      harness.guard.canActivate(
        context(
          methodFor(TestController.prototype, 'permission'),
          TestController,
          request({ user: user as AuthenticatedUser | undefined }),
        ),
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: { code: ERROR_CODES.INVALID_ACCESS_TOKEN },
    });
    expect(harness.authorizePermission).not.toHaveBeenCalled();
  });

  it('uses request.user.userId and the exact decorator key only', async () => {
    const harness = createHarness();
    const req = request({
      body: {
        userId: 'attacker',
        roles: ['SUPER_ADMIN'],
        permissions: ['platform.catalog.manage'],
      },
      query: { userId: 'attacker', permissions: 'platform.catalog.manage' },
      headers: { 'x-user-id': 'attacker', 'x-platform-role': 'SUPER_ADMIN' },
    });
    harness.authorizePermission.mockResolvedValue(granted());

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'permission'), TestController, req),
      ),
    ).resolves.toBe(true);

    expect(harness.authorizePermission).toHaveBeenCalledWith(userId, permissionKey);
    expect(req.platformAuthorization).toEqual({ userId, permissionKey });
  });

  it('passes structurally valid unknown keys to the service for a generic denial', async () => {
    const harness = createHarness();
    harness.authorizePermission.mockResolvedValue(denied('PERMISSION_NOT_RECOGNIZED'));

    const error = await captureError(
      harness.guard.canActivate(
        context(
          methodFor(UnknownPermissionController.prototype, 'unknownPermission'),
          UnknownPermissionController,
          request(),
        ),
      ),
    );

    expect(harness.authorizePermission).toHaveBeenCalledWith(
      userId,
      'platform.catalog.manage.extra',
    );
    expect(error?.getStatus()).toBe(403);
    expect(error?.getResponse()).toEqual({
      code: ERROR_CODES.FORBIDDEN,
      message: 'The requested operation is not allowed.',
    });
    expect(JSON.stringify(error?.getResponse())).not.toContain('platform.catalog.manage.extra');
  });

  it.each([
    ['USER_MISSING', 401, ERROR_CODES.INVALID_ACCESS_TOKEN],
    ['USER_INACTIVE', 409, ERROR_CODES.USER_STATE_INVALID],
    ['USER_SUSPENDED', 403, ERROR_CODES.ACCOUNT_SUSPENDED],
    ['NO_PLATFORM_ROLE', 403, ERROR_CODES.FORBIDDEN],
    ['PERMISSION_NOT_RECOGNIZED', 403, ERROR_CODES.FORBIDDEN],
    ['PERMISSION_NOT_GRANTED', 403, ERROR_CODES.FORBIDDEN],
  ] as const)('maps %s to %s %s', async (outcome, status, code) => {
    const harness = createHarness();
    harness.authorizePermission.mockResolvedValue(denied(outcome));

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'permission'), TestController, request()),
      ),
    ).rejects.toMatchObject({ status, response: { code } });
  });

  it.each([
    ['DATABASE_UNAVAILABLE', 503, ERROR_CODES.SERVICE_UNAVAILABLE],
    ['UNEXPECTED', 500, ERROR_CODES.INTERNAL_ERROR],
  ] as const)('maps SERVICE_FAILURE/%s to %s %s', async (reason, status, code) => {
    const harness = createHarness();
    harness.authorizePermission.mockResolvedValue(failure(reason));

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'permission'), TestController, request()),
      ),
    ).rejects.toMatchObject({ status, response: { code } });
  });

  it('returns a generic USER_MISSING response with no authorization metadata', async () => {
    const harness = createHarness();
    harness.authorizePermission.mockResolvedValue(denied('USER_MISSING'));

    const error = await captureError(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'permission'), TestController, request()),
      ),
    );

    expect(error?.getResponse()).toEqual({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
    expect(JSON.stringify(error?.getResponse())).not.toContain(permissionKey);
    expect(JSON.stringify(error?.getResponse())).not.toContain('SUPER_ADMIN');
  });
});
