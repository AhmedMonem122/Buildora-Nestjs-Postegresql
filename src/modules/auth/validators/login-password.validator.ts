import { ValidatorConstraint, type ValidatorConstraintInterface, Validate } from 'class-validator';
import { isLoginPasswordValid } from '../password-policy.js';

@ValidatorConstraint({ name: 'loginPassword', async: false })
class LoginPasswordValidator implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isLoginPasswordValid(value);
  }

  defaultMessage(): string {
    return 'password exceeds the maximum length';
  }
}

export function IsLoginPassword(): PropertyDecorator {
  return Validate(LoginPasswordValidator);
}
