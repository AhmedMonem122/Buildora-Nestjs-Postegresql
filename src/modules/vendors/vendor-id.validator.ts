import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Validates route-supplied tenant IDs before any database access. */
export function assertVendorId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Validation failed.',
    });
  }

  return value;
}
