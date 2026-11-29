/**
 * Fixed authentication policy values from §15 and §12.5.2. These are not
 * runtime-configurable: changing them changes the password contract itself.
 */
export const AUTH_PASSWORD_MIN_LENGTH = 12;
export const AUTH_PASSWORD_MAX_LENGTH = 128;

/**
 * Preconfigured Argon2id hash for unknown-email login attempts. It is the hash
 * of a discarded dummy value with the default §15 costs, never of a real
 * credential. `AUTH_LOGIN_DUMMY_HASH` may override it when costs are changed.
 */
export const AUTH_DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$b1gyyH+JELq4euj5eeu7dg$lQJAADlgPOFt00imN+JwKdtc7d/nF0XcM+qrcAwSr94';

/**
 * §12.10: registration email delivery is bounded by both the 15-minute and
 * daily IP windows. Both counters are cumulative.
 */
export const AUTH_REGISTER_RATE_LIMITS = [
  { scope: 'register-ip', subject: 'ip', limit: 5, windowMs: 15 * 60_000 },
  { scope: 'register-ip-day', subject: 'ip', limit: 20, windowMs: 24 * 60 * 60_000 },
] as const;

/** §12.10: both login dimensions are cumulative and use the same window. */
export const AUTH_LOGIN_RATE_LIMITS = [
  { scope: 'login-ip', subject: 'ip', limit: 10, windowMs: 15 * 60_000 },
  { scope: 'login-email', subject: 'body.email', limit: 5, windowMs: 15 * 60_000 },
] as const;

/**
 * §12.10: refresh is limited both by IP and by the session owning the presented
 * token. The session subject is resolved from the refresh token hash before the
 * global guard consumes either counter.
 */
export const AUTH_REFRESH_RATE_LIMITS = [
  { scope: 'refresh-ip', subject: 'ip', limit: 30, windowMs: 60_000 },
  { scope: 'refresh-session', subject: 'session-token', limit: 30, windowMs: 60_000 },
] as const;

/**
 * §12.10: CSRF recovery is bounded by IP and by the session owning the presented
 * refresh cookie. The lookup is read-only and never authorizes the token.
 */
export const AUTH_CSRF_RATE_LIMITS = [
  { scope: 'csrf-ip', subject: 'ip', limit: 60, windowMs: 60_000 },
  { scope: 'csrf-session', subject: 'session-token', limit: 30, windowMs: 60_000 },
] as const;

/**
 * §12.10: both logout routes are cumulative 30/min per IP and 30/min per
 * authenticated user. The user subject comes only from the verified guard
 * context, never from a request body.
 */
export const AUTH_LOGOUT_RATE_LIMITS = [
  { scope: 'logout-ip', subject: 'ip', limit: 30, windowMs: 60_000 },
  { scope: 'logout-user', subject: 'auth.user', limit: 30, windowMs: 60_000 },
] as const;

/**
 * §12.10: verification attempts are bounded by IP and by the SHA-256 hash of
 * the presented token. The raw token never reaches the counter key.
 */
export const AUTH_VERIFY_EMAIL_RATE_LIMITS = [
  { scope: 'verify-email-ip', subject: 'ip', limit: 10, windowMs: 15 * 60_000 },
  { scope: 'verify-email-token', subject: 'body.token', limit: 10, windowMs: 15 * 60_000 },
] as const;

/**
 * §12.10 defines only an authenticated-actor dimension for resend. The user
 * subject comes from the verified guard context, never from the request body.
 */
export const AUTH_RESEND_VERIFICATION_RATE_LIMITS = [
  { scope: 'resend-verification-user', subject: 'auth.user', limit: 3, windowMs: 15 * 60_000 },
] as const;

/**
 * §12.10: password recovery is bounded by both IP and canonical email. Both
 * counters are cumulative and use a fail-closed store.
 */
export const AUTH_FORGOT_PASSWORD_RATE_LIMITS = [
  { scope: 'forgot-password-ip', subject: 'ip', limit: 3, windowMs: 15 * 60_000 },
  { scope: 'forgot-password-email', subject: 'body.email', limit: 3, windowMs: 15 * 60_000 },
] as const;

/** §12.10: reset attempts are bounded by IP and canonical email. */
export const AUTH_RESET_PASSWORD_RATE_LIMITS = [
  { scope: 'reset-password-ip', subject: 'ip', limit: 5, windowMs: 15 * 60_000 },
  { scope: 'reset-password-email', subject: 'body.email', limit: 5, windowMs: 15 * 60_000 },
] as const;
