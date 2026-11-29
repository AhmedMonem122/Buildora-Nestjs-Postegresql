import { configuration } from './configuration.js';

describe('configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('maps validated environment variables into namespaced config', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://buildora:buildora@localhost:5432/buildora');
    vi.stubEnv('AUTH_JWT_SECRET', 'test-only-jwt-secret-at-least-32-characters');
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('PORT', '4000');
    vi.stubEnv('CORS_ORIGINS', 'https://app.buildora.test, https://admin.buildora.test');

    const config = configuration();

    expect(config.app.port).toBe(4000);
    expect(config.app.isProduction).toBe(false);
    expect(config.database.url).toBe('postgresql://buildora:buildora@localhost:5432/buildora');
    expect(config.http.corsOrigins).toEqual([
      'https://app.buildora.test',
      'https://admin.buildora.test',
    ]);
    expect(config.swagger.enabled).toBe(true);
    expect(config.rateLimit).toEqual({ windowMs: 60_000, max: 100 });
    expect(config.auth.jwt).toMatchObject({
      issuer: 'buildora',
      audience: 'buildora-api',
      accessTokenTtlSeconds: 900,
    });
    expect(config.auth.session).toMatchObject({
      refreshIdleTtlDays: 30,
      absoluteTtlDays: 90,
      maxSessionsPerUser: 10,
      revokeAllSessionsOnReuse: false,
    });
    expect(config.auth.refreshCookie.enabled).toBe(true);
    expect(config.auth.rateLimitStore).toBe('memory');
    expect(config.auth.loginDummyHash).toMatch(/^\$argon2id\$/);
    expect(config.email).toEqual({
      provider: 'console',
      brevoApiKey: undefined,
      fromAddress: undefined,
      fromName: 'Buildora',
      timeoutMs: 5000,
      retryAttempts: 2,
      retryBaseDelayMs: 500,
      webAppUrl: 'http://localhost:5173',
    });
  });

  it('preserves a zero retry count and reads configured Brevo values', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://buildora:buildora@localhost:5432/buildora');
    vi.stubEnv('AUTH_JWT_SECRET', 'test-only-jwt-secret-at-least-32-characters');
    vi.stubEnv('EMAIL_PROVIDER', 'brevo');
    vi.stubEnv('BREVO_API_KEY', 'test-only-key');
    vi.stubEnv('EMAIL_FROM_ADDRESS', 'no-reply@example.test');
    vi.stubEnv('EMAIL_RETRY_ATTEMPTS', '0');
    vi.stubEnv('WEB_APP_URL', 'https://app.example.test');

    expect(configuration().email).toMatchObject({
      provider: 'brevo',
      brevoApiKey: 'test-only-key',
      fromAddress: 'no-reply@example.test',
      retryAttempts: 0,
      webAppUrl: 'https://app.example.test',
    });
  });

  it('reads the opt-in account-wide reuse revocation flag', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://buildora:buildora@localhost:5432/buildora');
    vi.stubEnv('AUTH_JWT_SECRET', 'test-only-jwt-secret-at-least-32-characters');
    vi.stubEnv('AUTH_REVOKE_ALL_SESSIONS_ON_REUSE', 'true');

    expect(configuration().auth.session.revokeAllSessionsOnReuse).toBe(true);
  });

  it('disables CORS origins and Swagger by default in production', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://buildora:buildora@localhost:5432/buildora');
    vi.stubEnv('AUTH_JWT_SECRET', 'test-only-jwt-secret-at-least-32-characters');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CORS_ORIGINS', '');

    const config = configuration();

    expect(config.http.corsOrigins).toEqual([]);
    expect(config.http.trustProxy).toBe(1);
    expect(config.swagger.enabled).toBe(false);
  });

  it('fails fast when the database URL is missing', () => {
    vi.stubEnv('DATABASE_URL', '');

    expect(() => configuration()).toThrow(/DATABASE_URL/);
  });
});
