import {
  AUTH_DUMMY_PASSWORD_HASH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '../common/constants/auth.constants.js';
import {
  APP_NAME,
  APP_VERSION,
  DEFAULT_API_PREFIX,
  SWAGGER_PATH,
} from '../common/constants/app.constants.js';
import { DEFAULT_PORT, NodeEnvironment } from './environment.validation.js';

export interface ApplicationConfig {
  name: string;
  version: string;
  nodeEnv: NodeEnvironment;
  isProduction: boolean;
  isTest: boolean;
  port: number;
  apiPrefix: string;
  bodyLimit: string;
}

export interface HttpConfig {
  corsOrigins: string[];
  trustProxy: number;
}

export interface DatabaseConfig {
  url: string;
  directUrl?: string;
  poolMax: number;
}

export interface SwaggerConfig {
  enabled: boolean;
  path: string;
}

export interface LoggingConfig {
  level: string;
}

export interface RateLimitConfig {
  /** Length of the fixed window in milliseconds. */
  windowMs: number;
  /** Maximum number of requests per client inside one window. */
  max: number;
}

export interface Argon2Config {
  memoryKiB: number;
  timeCost: number;
  parallelism: number;
}

export interface JwtConfig {
  secret: string;
  issuer: string;
  audience: string;
  accessTokenTtlSeconds: number;
}

export interface SessionConfig {
  refreshIdleTtlDays: number;
  absoluteTtlDays: number;
  touchIntervalSeconds: number;
  maxSessionsPerUser: number;
  revokeAllSessionsOnReuse: boolean;
}

export type RefreshCookieSameSite = 'strict' | 'lax' | 'none';

export interface RefreshCookieConfig {
  enabled: boolean;
  name: string;
  path: string;
  sameSite: RefreshCookieSameSite;
  secure: boolean;
}

export type RateLimitStoreMode = 'memory' | 'postgres';

export type EmailProviderMode = 'console' | 'brevo';

export interface EmailConfig {
  provider: EmailProviderMode;
  brevoApiKey?: string;
  fromAddress?: string;
  fromName: string;
  timeoutMs: number;
  retryAttempts: number;
  retryBaseDelayMs: number;
  webAppUrl: string;
}

export interface AuthConfig {
  passwordMinLength: number;
  passwordMaxLength: number;
  emailVerificationTtlHours: number;
  passwordResetTtlMinutes: number;
  forgotPasswordFloorMs: number;
  forgotPasswordJitterMs: number;
  argon2: Argon2Config;
  loginDummyHash: string;
  jwt: JwtConfig;
  session: SessionConfig;
  refreshCookie: RefreshCookieConfig;
  csrfSecret?: string;
  trustedOrigins: string[];
  rateLimitStore: RateLimitStoreMode;
  rateLimitHashSecret?: string;
}

export interface PaymentConfig {
  provider: 'mock' | 'stripe';
  stripeSecretKey?: string;
  stripePublishableKey?: string;
  stripeWebhookSecret?: string;
}

export interface Configuration {
  app: ApplicationConfig;
  http: HttpConfig;
  database: DatabaseConfig;
  payment: PaymentConfig;
  swagger: SwaggerConfig;
  logging: LoggingConfig;
  rateLimit: RateLimitConfig;
  auth: AuthConfig;
  email: EmailConfig;
}

const DEVELOPMENT_CORS_ORIGINS = ['http://localhost:3000', 'http://localhost:5173'];

function readString(key: string, fallback: string): string {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : fallback;
}

function readRequiredString(key: string): string {
  const value = process.env[key]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return value;
}

function readOptionalString(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : undefined;
}

function readPositiveInteger(key: string, fallback: number): number {
  const rawValue = process.env[key];
  const parsedValue = rawValue ? Number(rawValue) : Number.NaN;

  return Number.isInteger(parsedValue) && parsedValue > 0 ? parsedValue : fallback;
}

function readNonNegativeInteger(key: string, fallback: number): number {
  const rawValue = process.env[key];
  const parsedValue = rawValue ? Number(rawValue) : Number.NaN;

  return Number.isInteger(parsedValue) && parsedValue >= 0 ? parsedValue : fallback;
}

function readBoolean(key: string, fallback: boolean): boolean {
  const rawValue = process.env[key]?.trim().toLowerCase();

  if (rawValue === undefined || rawValue.length === 0) {
    return fallback;
  }

  return rawValue === 'true';
}

function parseCorsOrigins(rawValue: string | undefined): string[] {
  return (rawValue ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/**
 * Maps the validated flat environment into typed, namespaced configuration.
 * Environment validation runs before this factory and guarantees required
 * variables exist.
 */
export function configuration(): Configuration {
  const nodeEnv =
    (process.env.NODE_ENV as NodeEnvironment | undefined) ?? NodeEnvironment.Development;
  const isProduction = nodeEnv === NodeEnvironment.Production;
  const isTest = nodeEnv === NodeEnvironment.Test;
  const configuredCorsOrigins = parseCorsOrigins(readOptionalString('CORS_ORIGINS'));
  const cookieEnabled = readBoolean('AUTH_REFRESH_COOKIE_ENABLED', !isProduction);

  if (isProduction && configuredCorsOrigins.includes('*')) {
    throw new Error('CORS_ORIGINS must list explicit origins in production; "*" is not allowed.');
  }

  return {
    app: {
      name: APP_NAME,
      version: APP_VERSION,
      nodeEnv,
      isProduction,
      isTest,
      port: readPositiveInteger('PORT', DEFAULT_PORT),
      apiPrefix: readString('API_PREFIX', DEFAULT_API_PREFIX),
      bodyLimit: readString('BODY_LIMIT', '1mb'),
    },
    http: {
      corsOrigins:
        configuredCorsOrigins.length > 0 || isProduction
          ? configuredCorsOrigins
          : DEVELOPMENT_CORS_ORIGINS,
      trustProxy: isProduction ? 1 : 0,
    },
    database: {
      url: readRequiredString('DATABASE_URL'),
      directUrl: readOptionalString('DIRECT_URL'),
      poolMax: readPositiveInteger('DATABASE_POOL_MAX', 10),
    },
    payment: {
      provider: readString('PAYMENT_PROVIDER', 'mock') as 'mock' | 'stripe',
      stripeSecretKey: readOptionalString('STRIPE_SECRET_KEY'),
      stripePublishableKey: readOptionalString('STRIPE_PUBLISHABLE_KEY'),
      stripeWebhookSecret: readOptionalString('STRIPE_WEBHOOK_SECRET'),
    },
    swagger: {
      enabled: readBoolean('SWAGGER_ENABLED', !isProduction),
      path: SWAGGER_PATH,
    },
    logging: {
      level: readString('LOG_LEVEL', 'info'),
    },
    rateLimit: {
      windowMs: readPositiveInteger('RATE_LIMIT_WINDOW_MS', 60_000),
      max: readPositiveInteger('RATE_LIMIT_MAX', 100),
    },
    auth: {
      passwordMinLength: AUTH_PASSWORD_MIN_LENGTH,
      passwordMaxLength: AUTH_PASSWORD_MAX_LENGTH,
      emailVerificationTtlHours: readPositiveInteger('AUTH_EMAIL_VERIFICATION_TTL_HOURS', 24),
      passwordResetTtlMinutes: readPositiveInteger('AUTH_PASSWORD_RESET_TTL_MINUTES', 30),
      forgotPasswordFloorMs: readNonNegativeInteger('AUTH_FORGOT_PASSWORD_FLOOR_MS', 750),
      forgotPasswordJitterMs: readNonNegativeInteger('AUTH_FORGOT_PASSWORD_JITTER_MS', 250),
      argon2: {
        memoryKiB: readPositiveInteger('ARGON2_MEMORY_KIB', 19_456),
        timeCost: readPositiveInteger('ARGON2_TIME_COST', 2),
        parallelism: readPositiveInteger('ARGON2_PARALLELISM', 1),
      },
      loginDummyHash: readString('AUTH_LOGIN_DUMMY_HASH', AUTH_DUMMY_PASSWORD_HASH),
      jwt: {
        secret: readRequiredString('AUTH_JWT_SECRET'),
        issuer: readString('AUTH_JWT_ISSUER', 'buildora'),
        audience: readString('AUTH_JWT_AUDIENCE', 'buildora-api'),
        accessTokenTtlSeconds: readPositiveInteger('AUTH_ACCESS_TOKEN_TTL_SECONDS', 900),
      },
      session: {
        refreshIdleTtlDays: readPositiveInteger('AUTH_REFRESH_IDLE_TTL_DAYS', 30),
        absoluteTtlDays: readPositiveInteger('AUTH_SESSION_ABSOLUTE_TTL_DAYS', 90),
        touchIntervalSeconds: readPositiveInteger('AUTH_SESSION_TOUCH_INTERVAL_SECONDS', 300),
        maxSessionsPerUser: readPositiveInteger('AUTH_MAX_SESSIONS_PER_USER', 10),
        revokeAllSessionsOnReuse: readBoolean('AUTH_REVOKE_ALL_SESSIONS_ON_REUSE', false),
      },
      refreshCookie: {
        enabled: cookieEnabled,
        name: readString('AUTH_REFRESH_COOKIE_NAME', 'buildora_refresh'),
        path: readString('AUTH_REFRESH_COOKIE_PATH', '/api/v1/auth'),
        sameSite: readString('AUTH_REFRESH_COOKIE_SAME_SITE', 'strict') as RefreshCookieSameSite,
        secure: readBoolean('AUTH_REFRESH_COOKIE_SECURE', true),
      },
      csrfSecret: readOptionalString('AUTH_CSRF_SECRET'),
      trustedOrigins: parseCorsOrigins(
        readOptionalString('AUTH_TRUSTED_ORIGINS') ??
          readString('WEB_APP_URL', 'http://localhost:5173'),
      ),
      rateLimitStore: readString('AUTH_RATE_LIMIT_STORE', 'memory') as RateLimitStoreMode,
      rateLimitHashSecret: readOptionalString('AUTH_RATE_LIMIT_HASH_SECRET'),
    },
    email: {
      provider: readString('EMAIL_PROVIDER', 'console') as EmailProviderMode,
      brevoApiKey: readOptionalString('BREVO_API_KEY'),
      fromAddress: readOptionalString('EMAIL_FROM_ADDRESS'),
      fromName: readString('EMAIL_FROM_NAME', 'Buildora'),
      timeoutMs: readPositiveInteger('EMAIL_TIMEOUT_MS', 5000),
      retryAttempts: readNonNegativeInteger('EMAIL_RETRY_ATTEMPTS', 2),
      retryBaseDelayMs: readPositiveInteger('EMAIL_RETRY_BASE_DELAY_MS', 500),
      webAppUrl: readString('WEB_APP_URL', 'http://localhost:5173'),
    },
  };
}
