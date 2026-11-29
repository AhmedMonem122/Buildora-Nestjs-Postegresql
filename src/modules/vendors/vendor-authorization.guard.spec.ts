import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../../common/auth/authenticated-user.interface.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { RequireVendorMembership } from './decorators/require-vendor-membership.decorator.js';
import { RequireVendorOwner } from './decorators/require-vendor-owner.decorator.js';
import { RequireVendorPermission } from './decorators/require-vendor-permission.decorator.js';
import { VendorAuthorizationGuard } from './vendor-authorization.guard.js';
import { VendorAuthorizationService } from './vendor-authorization.service.js';
import {
  INVALID_VENDOR_AUTHORIZATION_METADATA,
  VENDOR_AUTHORIZATION_METADATA_KEY,
} from './vendor-authorization.constants.js';
import type {
  VendorAuthorizationContext,
  VendorAuthorizationOutcome,
  VendorAuthorizationResult,
} from './vendor-authorization.types.js';

const userId = '11111111-1111-4111-8111-111111111111';
const vendorId = '22222222-2222-4222-8222-222222222222';
const alternativeVendorId = '99999999-9999-4999-8999-999999999999';
const memberId = '33333333-3333-4333-8333-333333333333';

class TestController {
  noMetadata(): void {}

  @RequireVendorMembership()
  membership(): void {}

  @RequireVendorOwner()
  owner(): void {}

  @RequireVendorPermission('vendor.read')
  permission(): void {}
}

class PublicConflictController {
  @Public()
  @RequireVendorMembership()
  conflict(): void {}
}

class MalformedMetadataController {
  malformed(): void {}
}

Reflect.defineMetadata(
  VENDOR_AUTHORIZATION_METADATA_KEY,
  { kind: 'unknown' },
  methodFor(MalformedMetadataController.prototype, 'malformed'),
);

class ConflictingMetadataController {
  conflict(): void {}
}

Reflect.defineMetadata(
  VENDOR_AUTHORIZATION_METADATA_KEY,
  INVALID_VENDOR_AUTHORIZATION_METADATA,
  methodFor(ConflictingMetadataController.prototype, 'conflict'),
);

interface TestRequest {
  user?: AuthenticatedUser;
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  vendorAuthorization?: VendorAuthorizationContext;
}

interface Harness {
  guard: VendorAuthorizationGuard;
  authorizeMembership: ReturnType<typeof vi.fn>;
  authorizePermission: ReturnType<typeof vi.fn>;
  authorizeOwner: ReturnType<typeof vi.fn>;
}

type Handler = (...args: never[]) => unknown;

function methodFor(target: object, name: string): Handler {
  const descriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(target, name);
  const value: unknown = descriptor?.value;

  if (typeof value !== 'function') {
    throw new Error(`Test method ${name} is missing.`);
  }

  return value as Handler;
}

function createHarness(): Harness {
  const authorizeMembership = vi.fn();
  const authorizePermission = vi.fn();
  const authorizeOwner = vi.fn();

  const authorization = {
    authorizeMembership,
    authorizePermission,
    authorizeOwner,
  } as unknown as VendorAuthorizationService;

  return {
    guard: new VendorAuthorizationGuard(new Reflector(), authorization),
    authorizeMembership,
    authorizePermission,
    authorizeOwner,
  };
}

function result(
  outcome: VendorAuthorizationOutcome,
  allowed: boolean,
  context?: VendorAuthorizationContext,
  failure?: 'DATABASE_UNAVAILABLE' | 'UNEXPECTED',
): VendorAuthorizationResult {
  return {
    outcome,
    allowed,
    ...(context === undefined ? {} : { context }),
    ...(failure === undefined ? {} : { failure }),
  };
}

const activeContext: VendorAuthorizationContext = {
  userId,
  vendorId,
  vendorStatus: 'ACTIVE',
  membershipId: memberId,
  isOwner: false,
};

function request(overrides: Partial<TestRequest> = {}): TestRequest {
  return {
    user: { userId, sessionId: '55555555-5555-4555-8555-555555555555' },
    params: { vendorId },
    body: {},
    query: {},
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

describe('VendorAuthorizationGuard', () => {
  it('skips routes without vendor authorization metadata', async () => {
    const harness = createHarness();
    const req = request();

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'noMetadata'), TestController, req),
      ),
    ).resolves.toBe(true);
    expect(harness.authorizeMembership).not.toHaveBeenCalled();
  });

  it('uses request.user.userId and request.params.vendorId only', async () => {
    const harness = createHarness();
    const req = request({
      params: { vendorId },
      body: { vendorId: alternativeVendorId, userId: 'attacker' },
      query: { vendorId: alternativeVendorId, userId: 'attacker' },
    });
    harness.authorizeMembership.mockResolvedValue(result('ACTIVE_NON_OWNER', true, activeContext));

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'membership'), TestController, req),
      ),
    ).resolves.toBe(true);
    expect(harness.authorizeMembership).toHaveBeenCalledWith(userId, vendorId);
    expect(req.vendorAuthorization).toEqual(activeContext);
  });

  it.each([undefined, '', 'not-a-uuid', 42])(
    'rejects invalid route vendor ID %s with 400 VALIDATION_ERROR',
    async (value) => {
      const harness = createHarness();
      const req = request({ params: { vendorId: value } });

      await expect(
        harness.guard.canActivate(
          context(methodFor(TestController.prototype, 'membership'), TestController, req),
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: ERROR_CODES.VALIDATION_ERROR },
      });
      expect(harness.authorizeMembership).not.toHaveBeenCalled();
    },
  );

  it('fails closed when the authenticated context is missing', async () => {
    const harness = createHarness();
    const req = request({ user: undefined });

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, 'membership'), TestController, req),
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: { code: ERROR_CODES.INVALID_ACCESS_TOKEN },
    });
  });

  it('fails closed when vendor metadata conflicts with @Public()', async () => {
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
    expect(harness.authorizeMembership).not.toHaveBeenCalled();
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
  ])('fails closed on %s metadata', async (_label, handler, controller) => {
    const harness = createHarness();

    await expect(
      harness.guard.canActivate(context(handler, controller, request())),
    ).rejects.toMatchObject({
      status: 500,
      response: { code: ERROR_CODES.INTERNAL_ERROR },
    });
  });

  it.each([
    ['membership', 'membership', 'authorizeMembership'],
    ['permission', 'permission', 'authorizePermission'],
    ['owner', 'owner', 'authorizeOwner'],
  ] as const)('calls the %s resolver for a %s requirement', async (_label, method, spyName) => {
    const harness = createHarness();
    harness[spyName].mockResolvedValue(result('ACTIVE_NON_OWNER', true, activeContext));

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, method), TestController, request()),
      ),
    ).resolves.toBe(true);
    expect(harness[spyName]).toHaveBeenCalledTimes(1);
  });

  it('passes the exact decorator permission key to the service', async () => {
    const harness = createHarness();
    harness.authorizePermission.mockResolvedValue(
      result('PERMISSION_GRANTED', true, activeContext),
    );

    await harness.guard.canActivate(
      context(methodFor(TestController.prototype, 'permission'), TestController, request()),
    );

    expect(harness.authorizePermission).toHaveBeenCalledWith(userId, vendorId, 'vendor.read');
  });

  it.each([
    ['VENDOR_MISSING', 'membership', 404, ERROR_CODES.NOT_FOUND, 'DATABASE_UNAVAILABLE'],
    ['VENDOR_INACTIVE', 'membership', 404, ERROR_CODES.NOT_FOUND, 'DATABASE_UNAVAILABLE'],
    [
      'MEMBERSHIP_MISSING_OR_INACTIVE',
      'membership',
      404,
      ERROR_CODES.NOT_FOUND,
      'DATABASE_UNAVAILABLE',
    ],
    ['USER_INACTIVE', 'membership', 409, ERROR_CODES.USER_STATE_INVALID, 'DATABASE_UNAVAILABLE'],
    ['USER_SUSPENDED', 'membership', 403, ERROR_CODES.ACCOUNT_SUSPENDED, 'DATABASE_UNAVAILABLE'],
    ['VENDOR_SUSPENDED', 'membership', 403, ERROR_CODES.FORBIDDEN, 'DATABASE_UNAVAILABLE'],
    ['ACTIVE_NON_OWNER', 'owner', 403, ERROR_CODES.FORBIDDEN, 'DATABASE_UNAVAILABLE'],
    ['PERMISSION_DENIED', 'permission', 403, ERROR_CODES.FORBIDDEN, 'DATABASE_UNAVAILABLE'],
    ['SERVICE_FAILURE', 'membership', 503, ERROR_CODES.SERVICE_UNAVAILABLE, 'DATABASE_UNAVAILABLE'],
    ['SERVICE_FAILURE', 'membership', 500, ERROR_CODES.INTERNAL_ERROR, 'UNEXPECTED'],
  ] as const)('maps %s to %s %s', async (outcome, method, status, code, failure) => {
    const harness = createHarness();
    const spy =
      method === 'membership'
        ? harness.authorizeMembership
        : method === 'permission'
          ? harness.authorizePermission
          : harness.authorizeOwner;
    spy.mockResolvedValue(result(outcome, false, undefined, failure));

    await expect(
      harness.guard.canActivate(
        context(methodFor(TestController.prototype, method), TestController, request()),
      ),
    ).rejects.toMatchObject({ status, response: { code } });
  });

  it('maps USER_MISSING to a generic 401 INVALID_ACCESS_TOKEN with no metadata', async () => {
    const harness = createHarness();
    harness.authorizeMembership.mockResolvedValue(result('USER_MISSING', false));

    const error = await harness.guard
      .canActivate(
        context(methodFor(TestController.prototype, 'membership'), TestController, request()),
      )
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
  });
});
