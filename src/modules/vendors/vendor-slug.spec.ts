import { buildVendorSlugCandidates, generateVendorSlug } from './vendor-slug.js';

describe('vendor slug generation', () => {
  it('generates lowercase kebab-case from an ASCII name', () => {
    expect(generateVendorSlug('Example Market')).toBe('example-market');
  });

  it('transliterates accented Latin characters', () => {
    expect(generateVendorSlug('  Café & Bar  ')).toBe('cafe-bar');
  });

  it('falls back to vendor when transliteration produces no ASCII characters', () => {
    expect(generateVendorSlug('東京ストア')).toBe('vendor');
    expect(generateVendorSlug('!!!')).toBe('vendor');
  });

  it('collapses and trims hyphens from edge-case names', () => {
    expect(generateVendorSlug('---Café---Bar---')).toBe('cafe-bar');
  });

  it('truncates to 80 characters and trims a trailing hyphen', () => {
    expect(generateVendorSlug('a'.repeat(120))).toBe('a'.repeat(80));
    expect(generateVendorSlug(`${'a'.repeat(79)} ${'b'.repeat(20)}`)).toBe('a'.repeat(79));
  });

  it('produces five candidates with bounded suffixes that stay within 80 characters', () => {
    expect(buildVendorSlugCandidates('Example Market')).toEqual([
      'example-market',
      'example-market-2',
      'example-market-3',
      'example-market-4',
      'example-market-5',
    ]);

    const candidates = buildVendorSlugCandidates('a'.repeat(120));

    expect(candidates).toHaveLength(5);
    expect(candidates[0]).toHaveLength(80);
    expect(candidates[1]).toBe(`${'a'.repeat(78)}-2`);
    expect(candidates.every((candidate) => candidate.length <= 80)).toBe(true);
  });
});
