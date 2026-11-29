/**
 * Explicit, mutually exclusive outcomes produced by the platform
 * authorization service. The outcome is the authoritative decision; there is
 * no independently mutable `allowed` flag that can contradict it.
 */
export type PlatformAuthorizationOutcome =
  | 'USER_MISSING'
  | 'USER_INACTIVE'
  | 'USER_SUSPENDED'
  | 'NO_PLATFORM_ROLE'
  | 'PERMISSION_NOT_RECOGNIZED'
  | 'PERMISSION_NOT_GRANTED'
  | 'PERMISSION_GRANTED'
  | 'SERVICE_FAILURE';

export type PlatformAuthorizationFailureReason = 'DATABASE_UNAVAILABLE' | 'UNEXPECTED';

/** Safe internal context. It is never serialized by a controller. */
export interface PlatformAuthorizationContext {
  userId: string;
  permissionKey: string;
}

export interface PlatformAuthorizationRequirement {
  kind: 'permission';
  permissionKey: string;
}

type PlatformAuthorizationDenialOutcome = Exclude<
  PlatformAuthorizationOutcome,
  'PERMISSION_GRANTED' | 'SERVICE_FAILURE'
>;

/** A discriminated union that makes contradictory authorization states impossible. */
export type PlatformAuthorizationResult =
  | { outcome: 'PERMISSION_GRANTED'; context: PlatformAuthorizationContext }
  | { outcome: PlatformAuthorizationDenialOutcome }
  | { outcome: 'SERVICE_FAILURE'; failure: PlatformAuthorizationFailureReason };
