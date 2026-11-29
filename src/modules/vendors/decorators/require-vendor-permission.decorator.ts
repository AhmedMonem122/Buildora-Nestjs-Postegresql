import { defineVendorAuthorizationRequirement } from '../vendor-authorization.constants.js';

/** Requires owner bypass or a persisted same-vendor grant for the given key. */
export const RequireVendorPermission = (permissionKey: string): MethodDecorator & ClassDecorator =>
  defineVendorAuthorizationRequirement({ kind: 'permission', permissionKey });
