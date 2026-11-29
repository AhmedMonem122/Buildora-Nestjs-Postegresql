import {
  isLoginPasswordValid,
  isPasswordPolicyValid,
  normalizeLoginPassword,
  normalizePassword,
} from './password-policy.js';

describe('password policy', () => {
  it('accepts exactly 12 and 128 code points', () => {
    expect(normalizePassword('a'.repeat(12))).toBe('a'.repeat(12));
    expect(normalizePassword('a'.repeat(128))).toBe('a'.repeat(128));
  });

  it('rejects 11 and 129 code points', () => {
    expect(isPasswordPolicyValid('a'.repeat(11))).toBe(false);
    expect(isPasswordPolicyValid('a'.repeat(129))).toBe(false);
  });

  it('counts supplementary-plane characters as one code point each', () => {
    const password = '\u{1F600}'.repeat(128);

    expect(Array.from(password)).toHaveLength(128);
    expect(isPasswordPolicyValid(password)).toBe(true);
  });

  it('normalizes to NFC without trimming', () => {
    expect(normalizePassword('é'.repeat(12))).toBe('é'.repeat(12));
    expect(normalizePassword('e\u0301'.repeat(12))).toBe('é'.repeat(12));
    expect(normalizePassword('  pass phrase123  ')).toBe('  pass phrase123  ');
  });

  it('rejects NUL and C0 control characters', () => {
    expect(isPasswordPolicyValid(`aaaaaaaaaaa\u0000`)).toBe(false);
    expect(isPasswordPolicyValid(`aaaaaaaaaaa\u001f`)).toBe(false);
    expect(isPasswordPolicyValid(`aaaaaaaaaaa\u007f`)).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(isPasswordPolicyValid(undefined)).toBe(false);
    expect(isPasswordPolicyValid(123)).toBe(false);
  });

  it('applies only the maximum code-point cap to login input', () => {
    expect(normalizeLoginPassword('short')).toBe('short');
    expect(normalizeLoginPassword('e\u0301'.repeat(128))).toBe('é'.repeat(128));
    expect(isLoginPasswordValid('a'.repeat(129))).toBe(false);
    expect(isLoginPasswordValid('\u{1F600}'.repeat(129))).toBe(false);
  });

  it('normalizes login input to NFC without trimming', () => {
    expect(normalizeLoginPassword('  e\u0301  ')).toBe('  é  ');
  });
});
