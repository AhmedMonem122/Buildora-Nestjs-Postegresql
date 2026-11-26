import { ValidatorConstraint, type ValidatorConstraintInterface, Validate } from 'class-validator';
import { isPasswordPolicyValid } from '../password-policy.js';

@ValidatorConstraint({ name: 'passwordPolicy', async: false })
class PasswordPolicyValidator implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isPasswordPolicyValid(value);
  }

  defaultMessage(): string {
    return 'password does not satisfy the password policy';
  }
}

export function IsValidPassword(): PropertyDecorator {
  return Validate(PasswordPolicyValidator);
}
