import type { PasswordHasher } from './password-hasher.js';
import { PasswordPolicyError } from './password-policy.js';
import { passwordPolicyViolation } from './password-policy.exception.js';

/**
 * §12.5.2: the service re-checks the acceptance policy before Argon2. DTO
 * validation is not the only enforcement point.
 */
export async function hashValidatedPassword(
  passwordHasher: PasswordHasher,
  password: string,
): Promise<string> {
  try {
    return await passwordHasher.hash(password);
  } catch (error) {
    if (error instanceof PasswordPolicyError) {
      throw passwordPolicyViolation();
    }

    throw error;
  }
}
