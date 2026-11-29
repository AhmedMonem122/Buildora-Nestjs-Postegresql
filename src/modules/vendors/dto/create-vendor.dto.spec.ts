import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { CreateVendorDto } from './create-vendor.dto.js';

async function validateDto(payload: Record<string, unknown>): Promise<ValidationError[]> {
  return validate(plainToInstance(CreateVendorDto, payload));
}

describe('CreateVendorDto', () => {
  it('accepts a valid name-only request', async () => {
    await expect(validateDto({ name: 'Example Market' })).resolves.toEqual([]);
  });

  it('requires a non-empty string name', async () => {
    expect(await validateDto({})).toHaveLength(1);
    expect(await validateDto({ name: '   ' })).toHaveLength(1);
    expect(await validateDto({ name: 42 })).toHaveLength(1);
  });

  it('NFC-normalizes and trims name before length validation', async () => {
    const dto = plainToInstance(CreateVendorDto, {
      name: `  ${'e\u0301'.normalize('NFC').repeat(160)}  `,
    });

    expect(dto.name).toBe('é'.repeat(160));
    expect(await validateDto({ name: `  ${'é'.repeat(160)}  ` })).toEqual([]);
    expect(await validateDto({ name: `  ${'é'.repeat(161)}  ` })).toHaveLength(1);
  });

  it('NFC-normalizes and trims description and rejects empty or oversized values', async () => {
    const dto = plainToInstance(CreateVendorDto, { description: '  Café  ' });

    expect(dto.description).toBe('Café');
    expect(await validateDto({ name: 'Example', description: '   ' })).toHaveLength(1);
    expect(await validateDto({ name: 'Example', description: 'a'.repeat(4000) })).toEqual([]);
    expect(await validateDto({ name: 'Example', description: 'a'.repeat(4001) })).toHaveLength(1);
  });

  it('canonicalizes contactEmail before validation', async () => {
    const dto = plainToInstance(CreateVendorDto, {
      contactEmail: '  Mixed.Case+Tag@Example.COM  ',
    });

    expect(dto.contactEmail).toBe('mixed.case+tag@example.com');
    expect(
      await validateDto({ name: 'Example', contactEmail: 'Mixed.Case+Tag@Example.COM' }),
    ).toEqual([]);
    expect(await validateDto({ name: 'Example', contactEmail: 'not-an-email' })).toHaveLength(1);
  });

  it('validates canonical E.164 phone numbers', async () => {
    expect(await validateDto({ name: 'Example', phone: '+12025550123' })).toEqual([]);
    expect(await validateDto({ name: 'Example', phone: '02025550123' })).toHaveLength(1);
    expect(await validateDto({ name: 'Example', phone: '+0123456789' })).toHaveLength(1);
  });

  it('rejects explicit null for every optional field', async () => {
    expect(await validateDto({ name: 'Example', description: null })).toHaveLength(1);
    expect(await validateDto({ name: 'Example', contactEmail: null })).toHaveLength(1);
    expect(await validateDto({ name: 'Example', phone: null })).toHaveLength(1);
  });
});
