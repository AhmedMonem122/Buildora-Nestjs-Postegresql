import { defineVendorAuthorizationRequirement } from '../vendor-authorization.constants.js';

/** Requires an active same-vendor membership for the authenticated user. */
export const RequireVendorMembership = (): MethodDecorator & ClassDecorator =>
  defineVendorAuthorizationRequirement({ kind: 'membership' });
