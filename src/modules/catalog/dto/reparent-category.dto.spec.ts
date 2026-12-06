import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { ReparentCategoryDto } from './reparent-category.dto.js';

async function validateDto(payload: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(ReparentCategoryDto, payload));
}

describe('ReparentCategoryDto', () => {
  it('requires parentId even when null', async () => {
    expect(await validateDto({})).toHaveLength(1);
  });

  it('accepts explicit null', async () => {
    const dto = plainToInstance(ReparentCategoryDto, { parentId: null });
    expect(dto.parentId).toBeNull();
    expect(await validateDto({ parentId: null })).toEqual([]);
  });

  it('validates UUID v7 when non-null', async () => {
    expect(await validateDto({ parentId: '018f1234-5678-7abc-9def-0123456789ab' })).toEqual([]);
    expect(await validateDto({ parentId: 'bad' })).toHaveLength(1);
  });
});
