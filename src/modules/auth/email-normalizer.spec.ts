import { EmailValidationError, normalizeEmail } from './email-normalizer.js';

describe('normalizeEmail', () => {
  it.each([
    ['Buyer@Example.com', 'buyer@example.com'],
    ['  USER+tag@Sub.Example.COM  ', 'user+tag@sub.example.com'],
    ['user@xn--exmple-cua.com', 'user@xn--exmple-cua.com'],
    ['a.b+c_d@example.co.uk', 'a.b+c_d@example.co.uk'],
  ])('canonicalizes %s to %s', (input, expected) => {
    expect(normalizeEmail(input)).toBe(expected);
  });

  it.each([
    '',
    'user@example.com extra',
    'user@exämple.com',
    'üser@example.com',
    'user@@example.com',
    '@example.com',
    'user@',
    '.user@example.com',
    'user.@example.com',
    'us..er@example.com',
    'user@localhost',
    'user@-example.com',
    'user@example-.com',
    'user@ex..ample.com',
    `${'a'.repeat(65)}@example.com`,
    `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}@example.com`,
  ])('rejects invalid mailbox %s', (input) => {
    expect(() => normalizeEmail(input)).toThrow(EmailValidationError);
  });

  it('rejects addresses over the 254-octet path limit', () => {
    const local = 'a'.repeat(64);
    const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.example.com`;

    expect(`${local}@${domain}`.length).toBeGreaterThan(254);
    expect(() => normalizeEmail(`${local}@${domain}`)).toThrow(EmailValidationError);
  });

  it('is idempotent for canonical values', () => {
    const canonical = normalizeEmail('Mixed.Case+Tag@Example.COM');

    expect(normalizeEmail(canonical)).toBe(canonical);
  });
});
