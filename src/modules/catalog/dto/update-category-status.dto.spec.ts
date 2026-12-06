import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { UpdateCategoryStatusDto } from './update-category-status.dto.js';

async function validateDto(payload: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(UpdateCategoryStatusDto, payload));
}

describe('UpdateCategoryStatusDto', () => {
  it('accepts ACTIVE/INACTIVE', async () => {
    expect(await validateDto({ status: 'ACTIVE' })).toEqual([]);
    expect(await validateDto({ status: 'INACTIVE' })).toEqual([]);
  });

  it('rejects invalid', async () => {
    expect(await validateDto({})).toHaveLength(1);
    expect(await validateDto({ status: 'PENDING' })).toHaveLength(1);
  });
});
