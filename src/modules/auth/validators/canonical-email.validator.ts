import { ValidatorConstraint, type ValidatorConstraintInterface, Validate } from 'class-validator';
import { normalizeEmail } from '../email-normalizer.js';

@ValidatorConstraint({ name: 'canonicalEmail', async: false })
class CanonicalEmailValidator implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') {
      return false;
    }

    try {
      return normalizeEmail(value) === value;
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'email must be a valid mailbox address';
  }
}

export function IsCanonicalEmail(): PropertyDecorator {
  return Validate(CanonicalEmailValidator);
}
