import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { AdminListCategoriesQueryDto } from './admin-list-categories-query.dto.js';

async function validateDto(payload: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(AdminListCategoriesQueryDto, payload));
}

describe('AdminListCategoriesQueryDto', () => {
  it('defaults to undefined view', async () => {
    expect(await validateDto({})).toEqual([]);
  });

  it('accepts tree/flat', async () => {
    expect(await validateDto({ view: 'tree' })).toEqual([]);
    expect(await validateDto({ view: 'flat' })).toEqual([]);
  });

  it('rejects invalid view', async () => {
    expect(await validateDto({ view: 'foo' })).toHaveLength(1);
  });
});
