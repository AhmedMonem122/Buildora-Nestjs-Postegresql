import { ValidatorConstraint, type ValidatorConstraintInterface, Validate } from 'class-validator';
import { isLoginPasswordValid } from '../password-policy.js';

/**
 * §12.5.2: `currentPassword` is only capped at 128 code points. Reusing the
 * full policy here would turn a password change into an acceptance-policy
 * oracle for the existing credential.
 */
@ValidatorConstraint({ name: 'currentPassword', async: false })
class CurrentPasswordValidator implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isLoginPasswordValid(value);
  }

  defaultMessage(): string {
    return 'currentPassword exceeds the maximum length.';
  }
}

export function IsCurrentPassword(): PropertyDecorator {
  return Validate(CurrentPasswordValidator);
}
