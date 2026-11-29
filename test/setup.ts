import 'reflect-metadata';

// Environment is read when `ConfigModule.forRoot()` is evaluated at module
// import time, which happens before test hooks run. Provide safe test defaults
// here so no test can accidentally connect to a real database or use a real
// credential. These values are deliberately non-production placeholders.
process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgresql://buildora:buildora@localhost:5432/buildora';
process.env.LOG_LEVEL ??= 'silent';
process.env.AUTH_JWT_SECRET ??= 'test-only-jwt-secret-at-least-32-characters';
process.env.AUTH_CSRF_SECRET ??= 'test-only-csrf-secret-at-least-32-characters';
process.env.AUTH_RATE_LIMIT_HASH_SECRET ??= 'test-only-rate-limit-secret-32-chars';
process.env.AUTH_TRUSTED_ORIGINS ??= 'http://localhost:5173';
process.env.AUTH_RATE_LIMIT_STORE ??= 'memory';
process.env.AUTH_REFRESH_COOKIE_ENABLED ??= 'true';
// Email delivery is inert by default in automated tests. No test contacts
// Brevo unless it explicitly overrides EMAIL_PROVIDER with a fake provider.
process.env.EMAIL_PROVIDER ??= 'console';
process.env.WEB_APP_URL ??= 'http://localhost:5173';
// Tests do not need the production anti-enumeration delay.
process.env.AUTH_FORGOT_PASSWORD_FLOOR_MS ??= '0';
process.env.AUTH_FORGOT_PASSWORD_JITTER_MS ??= '0';
