import { defineVendorAuthorizationRequirement } from '../vendor-authorization.constants.js';

/** Requires an active owner through the same-vendor membership/role chain. */
export const RequireVendorOwner = (): MethodDecorator & ClassDecorator =>
  defineVendorAuthorizationRequirement({ kind: 'owner' });
