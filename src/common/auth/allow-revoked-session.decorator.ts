import { SetMetadata, type CustomDecorator } from '@nestjs/common';

export const ALLOW_REVOKED_SESSION_KEY = 'allowRevokedSession';

/**
 * §12.5.1: route-scoped marker for `POST /auth/logout` only. It relaxes the
 * session-state check, never JWT verification or the session lookup, and it is
 * read from handler metadata only.
 */
export const AllowRevokedSession = (): CustomDecorator<string> =>
  SetMetadata(ALLOW_REVOKED_SESSION_KEY, true);
