import type { PlatformAuthorizationRequirement } from './platform-authorization.types.js';

/**
 * Code-level recognition only. These strings are not catalog rows, and this
 * module never creates, seeds, inserts, or upserts permission records.
 */
export const RECOGNIZED_PLATFORM_PERMISSION_KEYS = [
  'platform.admin.view',
  'platform.admin.manage',
  'platform.catalog.manage',
  'platform.users.manage',
  'platform.vendors.manage',
  'platform.orders.manage',
  'platform.payments.manage',
  'platform.coupons.manage',
  'platform.security.manage',
] as const;

export type RecognizedPlatformPermissionKey = (typeof RECOGNIZED_PLATFORM_PERMISSION_KEYS)[number];

const RECOGNIZED_KEY_SET: ReadonlySet<string> = new Set<string>(
  RECOGNIZED_PLATFORM_PERMISSION_KEYS,
);

/** Denies by exact tuple membership; a prefix check is never an authorization decision. */
export function isRecognizedPlatformPermissionKey(
  value: unknown,
): value is RecognizedPlatformPermissionKey {
  return typeof value === 'string' && RECOGNIZED_KEY_SET.has(value);
}

export const PLATFORM_AUTHORIZATION_METADATA_KEY = 'platform-authorization:requirement';
export const INVALID_PLATFORM_AUTHORIZATION_METADATA = 'platform-authorization:invalid' as const;

function isRequirement(value: unknown): value is PlatformAuthorizationRequirement {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as { kind?: unknown; permissionKey?: unknown };

  return (
    candidate.kind === 'permission' &&
    typeof candidate.permissionKey === 'string' &&
    candidate.permissionKey.length > 0
  );
}

export function isSamePlatformAuthorizationRequirement(left: unknown, right: unknown): boolean {
  if (!isRequirement(left) || !isRequirement(right)) {
    return false;
  }

  return left.permissionKey === right.permissionKey;
}

export function isValidPlatformAuthorizationRequirement(
  value: unknown,
): value is PlatformAuthorizationRequirement {
  return isRequirement(value);
}

/**
 * Stores one explicit requirement on a method or controller. Stacking two
 * different platform authorization decorators on the same target writes an
 * invalid marker so the guard fails closed instead of silently overriding it.
 */
export function definePlatformAuthorizationRequirement(
  requirement: PlatformAuthorizationRequirement,
): MethodDecorator & ClassDecorator {
  return ((target: object, _propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => {
    const methodValue: unknown = descriptor?.value;
    const metadataTarget: object = typeof methodValue === 'function' ? methodValue : target;
    const existing = Reflect.getOwnMetadata(
      PLATFORM_AUTHORIZATION_METADATA_KEY,
      metadataTarget,
    ) as unknown;
    const isConflicting =
      existing === INVALID_PLATFORM_AUTHORIZATION_METADATA ||
      (existing !== undefined && !isSamePlatformAuthorizationRequirement(existing, requirement));

    Reflect.defineMetadata(
      PLATFORM_AUTHORIZATION_METADATA_KEY,
      isConflicting ? INVALID_PLATFORM_AUTHORIZATION_METADATA : requirement,
      metadataTarget,
    );

    return descriptor;
  }) as MethodDecorator & ClassDecorator;
}
