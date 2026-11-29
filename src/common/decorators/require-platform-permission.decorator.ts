import { definePlatformAuthorizationRequirement } from '../auth/platform-authorization.constants.js';

/** Requires a persisted platform role grant for the given exact permission key. */
export const RequirePlatformPermission = (
  permissionKey: string,
): MethodDecorator & ClassDecorator =>
  definePlatformAuthorizationRequirement({ kind: 'permission', permissionKey });
