import type { VendorAuthorizationRequirement } from './vendor-authorization.types.js';

/**
 * Code-level recognition only. These strings are not catalog rows, and this
 * module never creates, seeds, inserts, or upserts permission records.
 */
export const RECOGNIZED_VENDOR_PERMISSION_KEYS = [
  'vendor.read',
  'vendor.update',
  'vendor.member.read',
  'vendor.member.manage',
  'vendor.member.role.manage',
  'vendor.role.read',
  'vendor.role.manage',
  'vendor.contractor_profile.read',
  'vendor.contractor_profile.manage',
] as const;

export type RecognizedVendorPermissionKey = (typeof RECOGNIZED_VENDOR_PERMISSION_KEYS)[number];

const RECOGNIZED_KEY_SET: ReadonlySet<string> = new Set<string>(RECOGNIZED_VENDOR_PERMISSION_KEYS);

/** Denies by exact tuple membership; a prefix check is never an authorization decision. */
export function isRecognizedVendorPermissionKey(
  value: unknown,
): value is RecognizedVendorPermissionKey {
  return typeof value === 'string' && RECOGNIZED_KEY_SET.has(value);
}

export const VENDOR_AUTHORIZATION_METADATA_KEY = 'vendor-authorization:requirement';
export const INVALID_VENDOR_AUTHORIZATION_METADATA = 'vendor-authorization:invalid' as const;

function isRequirement(value: unknown): value is VendorAuthorizationRequirement {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as { kind?: unknown; permissionKey?: unknown };

  if (candidate.kind === 'membership' || candidate.kind === 'owner') {
    return true;
  }

  return (
    candidate.kind === 'permission' &&
    typeof candidate.permissionKey === 'string' &&
    candidate.permissionKey.length > 0
  );
}

export function isSameVendorAuthorizationRequirement(left: unknown, right: unknown): boolean {
  if (!isRequirement(left) || !isRequirement(right) || left.kind !== right.kind) {
    return false;
  }

  if (left.kind === 'permission' && right.kind === 'permission') {
    return left.permissionKey === right.permissionKey;
  }

  return true;
}

export function isValidVendorAuthorizationRequirement(
  value: unknown,
): value is VendorAuthorizationRequirement {
  return isRequirement(value);
}

/**
 * Stores one explicit requirement on a method or controller. Stacking two
 * different vendor authorization decorators on the same target writes an
 * invalid marker so the guard fails closed instead of silently overriding it.
 */
export function defineVendorAuthorizationRequirement(
  requirement: VendorAuthorizationRequirement,
): MethodDecorator & ClassDecorator {
  return ((target: object, _propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => {
    const methodValue: unknown = descriptor?.value;
    const metadataTarget: object = typeof methodValue === 'function' ? methodValue : target;
    const existing = Reflect.getOwnMetadata(
      VENDOR_AUTHORIZATION_METADATA_KEY,
      metadataTarget,
    ) as unknown;
    const isConflicting =
      existing === INVALID_VENDOR_AUTHORIZATION_METADATA ||
      (existing !== undefined && !isSameVendorAuthorizationRequirement(existing, requirement));

    Reflect.defineMetadata(
      VENDOR_AUTHORIZATION_METADATA_KEY,
      isConflicting ? INVALID_VENDOR_AUTHORIZATION_METADATA : requirement,
      metadataTarget,
    );

    return descriptor;
  }) as MethodDecorator & ClassDecorator;
}
