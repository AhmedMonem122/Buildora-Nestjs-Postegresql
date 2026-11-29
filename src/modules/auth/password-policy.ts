import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '../../common/constants/auth.constants.js';

export class PasswordPolicyError extends Error {
  constructor() {
    super('Password does not satisfy the password policy.');
    this.name = 'PasswordPolicyError';
  }
}

/**
 * §12.5.2: NFC normalization, code-point bounds, no trimming, and rejection of
 * NUL/C0 controls before Argon2 is ever called.
 */
export function normalizePassword(input: string): string {
  if (typeof input !== 'string') {
    throw new PasswordPolicyError();
  }

  const normalized = input.normalize('NFC');
  const codePoints = Array.from(normalized);

  if (
    codePoints.length < AUTH_PASSWORD_MIN_LENGTH ||
    codePoints.length > AUTH_PASSWORD_MAX_LENGTH
  ) {
    throw new PasswordPolicyError();
  }

  if (
    codePoints.some((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return codePoint <= 0x1f || codePoint === 0x7f;
    })
  ) {
    throw new PasswordPolicyError();
  }

  return normalized;
}

/**
 * §12.5.2 login rule: the full acceptance policy is not re-applied. Only the
 * 128-code-point over-size guard and NFC normalization are used; shorter
 * values and control characters must fail as ordinary credentials, not as a
 * policy oracle.
 */
export function normalizeLoginPassword(input: string): string {
  if (typeof input !== 'string') {
    throw new PasswordPolicyError();
  }

  const normalized = input.normalize('NFC');

  if (Array.from(normalized).length > AUTH_PASSWORD_MAX_LENGTH) {
    throw new PasswordPolicyError();
  }

  return normalized;
}

export function isLoginPasswordValid(input: unknown): boolean {
  if (typeof input !== 'string') {
    return false;
  }

  try {
    normalizeLoginPassword(input);
    return true;
  } catch {
    return false;
  }
}

export function isPasswordPolicyValid(input: unknown): boolean {
  if (typeof input !== 'string') {
    return false;
  }

  try {
    normalizePassword(input);
    return true;
  } catch {
    return false;
  }
}
