/**
 * Fixed authentication policy values from §15 and §12.5.2. These are not
 * runtime-configurable: changing them changes the password contract itself.
 */
export const AUTH_PASSWORD_MIN_LENGTH = 12;
export const AUTH_PASSWORD_MAX_LENGTH = 128;

export const AUTH_REGISTER_RATE_LIMIT = {
  limit: 5,
  windowMs: 15 * 60_000,
} as const;
