import { DEFAULT_PORT, validateEnvironment } from './environment.validation.js';

const REQUIRED_ENV = {
  DATABASE_URL: 'postgresql://buildora:buildora@localhost:5432/buildora',
  AUTH_JWT_SECRET: 'test-only-jwt-secret-at-least-32-characters',
  AUTH_CSRF_SECRET: 'test-only-csrf-secret-at-least-32-characters',
};

describe('validateEnvironment', () => {
  it('applies documented defaults', () => {
    const environment = validateEnvironment({ ...REQUIRED_ENV });

    expect(environment.NODE_ENV).toBe('development');
    expect(environment.PORT).toBe(DEFAULT_PORT);
    expect(environment.API_PREFIX).toBe('api/v1');
    expect(environment.DATABASE_POOL_MAX).toBe(10);
    expect(environment.LOG_LEVEL).toBe('info');
  });

  it('parses the account-wide reuse revocation flag', () => {
    expect(
      validateEnvironment({
        ...REQUIRED_ENV,
        AUTH_REVOKE_ALL_SESSIONS_ON_REUSE: 'true',
      }).AUTH_REVOKE_ALL_SESSIONS_ON_REUSE,
    ).toBe(true);
  });

  it('coerces numeric values from strings', () => {
    const environment = validateEnvironment({
      ...REQUIRED_ENV,
      PORT: '4000',
      DATABASE_POOL_MAX: '3',
    });

    expect(environment.PORT).toBe(4000);
    expect(environment.DATABASE_POOL_MAX).toBe(3);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnvironment({})).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range port', () => {
    expect(() => validateEnvironment({ ...REQUIRED_ENV, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects an unsupported NODE_ENV', () => {
    expect(() => validateEnvironment({ ...REQUIRED_ENV, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('parses SWAGGER_ENABLED as a boolean', () => {
    const enabled = validateEnvironment({ ...REQUIRED_ENV, SWAGGER_ENABLED: 'true' });
    const disabled = validateEnvironment({ ...REQUIRED_ENV, SWAGGER_ENABLED: 'false' });

    expect(enabled.SWAGGER_ENABLED).toBe(true);
    expect(disabled.SWAGGER_ENABLED).toBe(false);
  });

  it('requires a dummy hash with matching Argon2id costs', () => {
    expect(() => validateEnvironment({ ...REQUIRED_ENV, ARGON2_MEMORY_KIB: '8192' })).toThrow(
      /AUTH_LOGIN_DUMMY_HASH/,
    );

    expect(() =>
      validateEnvironment({
        ...REQUIRED_ENV,
        ARGON2_MEMORY_KIB: '8192',
        AUTH_LOGIN_DUMMY_HASH:
          '$argon2id$v=19$m=8192,t=2,p=1$b1gyyH+JELq4euj5eeu7dg$lQJAADlgPOFt00imN+JwKdtc7d/nF0XcM+qrcAwSr94',
      }),
    ).not.toThrow();
  });

  it('requires absolute http(s) origins without paths or wildcards', () => {
    expect(() =>
      validateEnvironment({
        ...REQUIRED_ENV,
        AUTH_TRUSTED_ORIGINS: 'https://app.example.com, http://localhost:5173',
      }),
    ).not.toThrow();

    for (const origin of [
      'https://app.example.com/path',
      'https://app.example.com/',
      'https://*.example.com',
      'ftp://app.example.com',
      'app.example.com',
    ]) {
      expect(() => validateEnvironment({ ...REQUIRED_ENV, AUTH_TRUSTED_ORIGINS: origin })).toThrow(
        /AUTH_TRUSTED_ORIGINS/,
      );
    }
  });

  it('requires the distributed limiter in production', () => {
    const production = {
      ...REQUIRED_ENV,
      NODE_ENV: 'production',
      AUTH_REFRESH_COOKIE_ENABLED: 'false',
    };

    expect(() => validateEnvironment(production)).toThrow(/AUTH_RATE_LIMIT_STORE/);

    expect(() =>
      validateEnvironment({
        ...production,
        AUTH_RATE_LIMIT_STORE: 'postgres',
        AUTH_RATE_LIMIT_HASH_SECRET: 'test-only-rate-limit-secret-32-chars',
      }),
    ).toThrow(/EMAIL_PROVIDER/);

    expect(() =>
      validateEnvironment({
        ...production,
        AUTH_RATE_LIMIT_STORE: 'postgres',
        AUTH_RATE_LIMIT_HASH_SECRET: 'test-only-rate-limit-secret-32-chars',
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'test-only-brevo-key',
        EMAIL_FROM_ADDRESS: 'no-reply@example.test',
      }),
    ).not.toThrow();
  });

  it('requires Brevo credentials and rejects console email in production', () => {
    expect(() => validateEnvironment({ ...REQUIRED_ENV, EMAIL_PROVIDER: 'brevo' })).toThrow(
      /BREVO_API_KEY/,
    );

    expect(() =>
      validateEnvironment({
        ...REQUIRED_ENV,
        NODE_ENV: 'production',
        AUTH_REFRESH_COOKIE_ENABLED: 'false',
        AUTH_RATE_LIMIT_STORE: 'postgres',
        AUTH_RATE_LIMIT_HASH_SECRET: 'test-only-rate-limit-secret-32-chars',
      }),
    ).toThrow(/EMAIL_PROVIDER=brevo/);
  });

  it('enforces the documented email timeout, retry, and URL bounds', () => {
    expect(() => validateEnvironment({ ...REQUIRED_ENV, EMAIL_TIMEOUT_MS: '999' })).toThrow(
      /EMAIL_TIMEOUT_MS/,
    );
    expect(() => validateEnvironment({ ...REQUIRED_ENV, EMAIL_RETRY_ATTEMPTS: '-1' })).toThrow(
      /EMAIL_RETRY_ATTEMPTS/,
    );
    expect(() => validateEnvironment({ ...REQUIRED_ENV, EMAIL_RETRY_BASE_DELAY_MS: '99' })).toThrow(
      /EMAIL_RETRY_BASE_DELAY_MS/,
    );
    expect(() =>
      validateEnvironment({ ...REQUIRED_ENV, WEB_APP_URL: 'https://app.example.test/path' }),
    ).toThrow(/WEB_APP_URL/);
  });
});
