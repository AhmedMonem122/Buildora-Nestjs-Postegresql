import type { VendorStatus } from '../../generated/prisma/client.js';

/**
 * Explicit, mutually exclusive outcomes produced by the vendor authorization
 * service. Terminal outcomes are never reinterpreted as a non-owner result.
 */
export type VendorAuthorizationOutcome =
  | 'VENDOR_MISSING'
  | 'VENDOR_INACTIVE'
  | 'VENDOR_SUSPENDED'
  | 'USER_MISSING'
  | 'USER_INACTIVE'
  | 'USER_SUSPENDED'
  | 'MEMBERSHIP_MISSING_OR_INACTIVE'
  | 'ACTIVE_NON_OWNER'
  | 'ACTIVE_OWNER'
  | 'PERMISSION_GRANTED'
  | 'PERMISSION_DENIED'
  | 'SERVICE_FAILURE';

export type VendorAuthorizationFailureReason = 'DATABASE_UNAVAILABLE' | 'UNEXPECTED';

/** Safe internal context. It is never serialized by a controller. */
export interface VendorAuthorizationContext {
  userId: string;
  vendorId: string;
  vendorStatus: VendorStatus;
  membershipId: string;
  isOwner: boolean;
}

export interface VendorAuthorizationResult {
  outcome: VendorAuthorizationOutcome;
  allowed: boolean;
  context?: VendorAuthorizationContext;
  failure?: VendorAuthorizationFailureReason;
}

export type VendorAuthorizationRequirement =
  { kind: 'membership' } | { kind: 'permission'; permissionKey: string } | { kind: 'owner' };
