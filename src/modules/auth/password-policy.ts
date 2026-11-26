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
