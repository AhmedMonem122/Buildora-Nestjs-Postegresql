import { Prisma } from '../../generated/prisma/client.js';
import { isCategoryNameConflict } from './category-name-conflict.js';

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

describe('isCategoryNameConflict', () => {
  it('recognizes sibling index', () => {
    expect(
      isCategoryNameConflict(
        knownError('P2002', {
          driverAdapterError: { cause: { constraint: { index: 'categories_sibling_name_ci' } } },
        }),
      ),
    ).toBe(true);
  });

  it('recognizes root index', () => {
    expect(
      isCategoryNameConflict(
        knownError('P2002', {
          driverAdapterError: { cause: { constraint: { index: 'categories_root_name_ci' } } },
        }),
      ),
    ).toBe(true);
  });

  it('rejects unrelated P2002', () => {
    expect(
      isCategoryNameConflict(
        knownError('P2002', {
          driverAdapterError: { cause: { constraint: { index: 'categories_parent_id_idx' } } },
        }),
      ),
    ).toBe(false);
  });

  it('rejects malformed metadata and non-P2002', () => {
    expect(isCategoryNameConflict(knownError('P2002'))).toBe(false);
    expect(isCategoryNameConflict(knownError('P2003'))).toBe(false);
    expect(isCategoryNameConflict(new Error('x'))).toBe(false);
    expect(isCategoryNameConflict(null)).toBe(false);
  });
});
