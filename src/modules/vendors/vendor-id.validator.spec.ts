import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { assertVendorId } from './vendor-id.validator.js';

describe('assertVendorId', () => {
  it.each([
    '22222222-2222-4222-8222-222222222222',
    '22222222-2222-7222-8222-222222222222',
    'ABCDEF12-3456-4ABC-8DEF-0123456789AB',
  ])('accepts %s', (value) => {
    expect(assertVendorId(value)).toBe(value);
  });

  it.each([
    undefined,
    null,
    42,
    '',
    '22222222-2222-4222-8222-22222222222',
    '22222222-2222-4222-7222-222222222222',
    'not-a-uuid',
  ])('rejects %s with the stable validation error', (value) => {
    expect(() => assertVendorId(value)).toThrowError(
      expect.objectContaining({
        status: 400,
        response: expect.objectContaining({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Validation failed.',
        }),
      }),
    );
  });
});
