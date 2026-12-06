import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { CreateCategoryDto } from './create-category.dto.js';

async function validateDto(payload: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(CreateCategoryDto, payload));
}

describe('CreateCategoryDto', () => {
  it('accepts name only and normalizes', async () => {
    const dto = plainToInstance(CreateCategoryDto, { name: '  Café  ' });
    expect(dto.name).toBe('Café');
    await expect(validateDto({ name: '  Café  ' })).resolves.toEqual([]);
  });

  it('rejects empty after trim', async () => {
    expect(await validateDto({ name: '   ' })).toHaveLength(1);
  });

  it('enforces 120 max', async () => {
    expect(await validateDto({ name: 'a'.repeat(120) })).toEqual([]);
    expect(await validateDto({ name: 'a'.repeat(121) })).toHaveLength(1);
  });

  it('accepts omitted or null parentId', async () => {
    expect(await validateDto({ name: 'x' })).toEqual([]);
    expect(await validateDto({ name: 'x', parentId: null })).toEqual([]);
  });

  it('validates UUID v7 parentId', async () => {
    expect(
      await validateDto({ name: 'x', parentId: '018f1234-5678-7abc-9def-0123456789ab' }),
    ).toEqual([]);
    expect(await validateDto({ name: 'x', parentId: 'not-a-uuid' })).toHaveLength(1);
    expect(await validateDto({ name: 'x', parentId: 42 })).toHaveLength(1);
  });
});
