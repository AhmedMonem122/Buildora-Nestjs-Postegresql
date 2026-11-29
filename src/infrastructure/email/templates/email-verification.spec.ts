import {
  buildEmailVerificationTemplate,
  buildVerificationUrl,
  EMAIL_VERIFICATION_TAG,
} from './email-verification.js';

describe('email verification template', () => {
  const token = 'a'.repeat(43);

  it('builds the action link only from the configured application URL', () => {
    const url = buildVerificationUrl('https://app.example.test', token);

    expect(new URL(url).origin).toBe('https://app.example.test');
    expect(new URL(url).pathname).toBe('/auth/verify-email');
    expect(new URL(url).searchParams.get('token')).toBe(token);
  });

  it('ignores paths, queries, and fragments supplied in configuration', () => {
    const url = buildVerificationUrl('https://app.example.test/evil?host=attacker#frag', token);
    const parsed = new URL(url);

    expect(parsed.origin).toBe('https://app.example.test');
    expect(parsed.pathname).toBe('/auth/verify-email');
    expect(parsed.searchParams.get('host')).toBeNull();
    expect(parsed.hash).toBe('');
  });

  it('renders a professional HTML message, plain-text alternative, and tag', () => {
    const url = buildVerificationUrl('https://app.example.test', token);
    const template = buildEmailVerificationTemplate(url);

    expect(template.subject).toContain('Verify');
    expect(template.html).toContain(url);
    expect(template.text).toContain(url);
    expect(template.html).toContain('Verify email address');
    expect(EMAIL_VERIFICATION_TAG).toBe('email-verification');
  });

  it('escapes HTML-special characters in the URL', () => {
    const template = buildEmailVerificationTemplate('https://app.test/?x="<>');

    expect(template.html).not.toContain('"<>');
    expect(template.html).toContain('&quot;&lt;&gt;');
  });
});
