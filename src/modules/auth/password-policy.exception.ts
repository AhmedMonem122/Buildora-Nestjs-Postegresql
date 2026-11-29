import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';

/** Stable §12.5.2 response for every rejected password value. */
export function passwordPolicyViolation(): BadRequestException {
  return new BadRequestException({
    code: ERROR_CODES.PASSWORD_POLICY_VIOLATION,
    message: 'Password does not satisfy the password policy.',
  });
}
