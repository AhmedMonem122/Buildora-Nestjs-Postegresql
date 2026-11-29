import { Prisma } from '../../generated/prisma/client.js';
import { isVendorSlugConflict } from './vendor-slug-conflict.js';

function knownError(
  code: string,
  meta?: Record<string, unknown>,
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code,
    clientVersion: '7.10.1',
    meta,
  });
}

describe('isVendorSlugConflict', () => {
  it('recognizes the exact vendors_slug_key constraint in adapter metadata', () => {
    expect(
      isVendorSlugConflict(
        knownError('P2002', {
          driverAdapterError: { cause: { constraint: { index: 'vendors_slug_key' } } },
          modelName: 'Vendor',
        }),
      ),
    ).toBe(true);
  });

  it('rejects a different P2002 constraint', () => {
    expect(
      isVendorSlugConflict(
        knownError('P2002', {
          driverAdapterError: {
            cause: { constraint: { index: 'vendor_roles_vendor_id_key_key' } },
          },
          modelName: 'VendorRole',
        }),
      ),
    ).toBe(false);
  });

  it('rejects missing or malformed metadata', () => {
    expect(isVendorSlugConflict(knownError('P2002'))).toBe(false);
    expect(isVendorSlugConflict(knownError('P2002', {}))).toBe(false);
    expect(isVendorSlugConflict(knownError('P2002', { target: ['slug'] }))).toBe(false);
    expect(
      isVendorSlugConflict(
        knownError('P2002', {
          driverAdapterError: { cause: { constraint: { fields: ['slug'] } } },
        }),
      ),
    ).toBe(false);
    expect(
      isVendorSlugConflict(knownError('P2002', { driverAdapterError: { cause: 'unexpected' } })),
    ).toBe(false);
  });

  it('rejects non-P2002 errors and non-Prisma values', () => {
    expect(isVendorSlugConflict(knownError('P2003'))).toBe(false);
    expect(isVendorSlugConflict(new Error('vendors_slug_key'))).toBe(false);
    expect(isVendorSlugConflict(null)).toBe(false);
  });
});
