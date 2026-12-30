import { plainToInstance, Transform, Type } from 'class-transformer';
import { AUTH_DUMMY_PASSWORD_HASH } from '../common/constants/auth.constants.js';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  Matches,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
  type ValidationError,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export const DEFAULT_PORT = 3000;
const MIN_PORT = 1;
const MAX_PORT = 65_535;

function toOptionalBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === '') {
    return undefined;
  }

  if (value === true || value === 'true') {
    return true;
  }

  if (value === false || value === 'false') {
    return false;
  }

  // Return the original value so @IsBoolean reports a useful error.
  return value;
}

/**
 * Raw environment contract. Values are validated and normalised once at
 * startup so the rest of the application can rely on typed configuration.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(MIN_PORT)
  @Max(MAX_PORT)
  PORT: number = DEFAULT_PORT;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  /** Direct (non-pooled) Neon connection. Used by Prisma Migrate only. */
  @IsOptional()
  @IsString()
  DIRECT_URL?: string;

  @IsString()
  @IsNotEmpty()
  API_PREFIX: string = 'api/v1';

  /** Comma-separated list of allowed browser origins. */
  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  SWAGGER_ENABLED?: boolean;

  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL: string = 'info';

  @IsString()
  @IsNotEmpty()
  BODY_LIMIT: string = '1mb';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  DATABASE_POOL_MAX: number = 10;

  /** Length of the rate-limit window in milliseconds. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_WINDOW_MS: number = 60_000;

  /** Maximum number of requests per client inside one window. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_MAX: number = 100;

  /** Registration creates a verification token with this lifetime. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_EMAIL_VERIFICATION_TTL_HOURS: number = 24;

  /** Password-reset links are single-use and expire within this window. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_PASSWORD_RESET_TTL_MINUTES: number = 30;

  /** Both branches of forgot-password wait at least this long (§12.6). */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  AUTH_FORGOT_PASSWORD_FLOOR_MS: number = 750;

  /** Bounded random addition to the forgot-password response floor. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  AUTH_FORGOT_PASSWORD_JITTER_MS: number = 250;

  /** Argon2id memory cost in KiB (§15). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ARGON2_MEMORY_KIB: number = 19_456;

  /** Argon2id pass count (§15). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ARGON2_TIME_COST: number = 2;

  /** Argon2id parallelism (§15). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(255)
  ARGON2_PARALLELISM: number = 1;

  /** Optional override for the preconfigured unknown-email verification hash. */
  @IsOptional()
  @IsString()
  @Matches(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[\w+/]{22}\$[\w+/]{43}$/)
  AUTH_LOGIN_DUMMY_HASH?: string;

  @IsString()
  @MinLength(32)
  AUTH_JWT_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  AUTH_JWT_ISSUER: string = 'buildora';

  @IsString()
  @IsNotEmpty()
  AUTH_JWT_AUDIENCE: string = 'buildora-api';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_ACCESS_TOKEN_TTL_SECONDS: number = 900;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_REFRESH_IDLE_TTL_DAYS: number = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_SESSION_ABSOLUTE_TTL_DAYS: number = 90;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_SESSION_TOUCH_INTERVAL_SECONDS: number = 300;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_MAX_SESSIONS_PER_USER: number = 10;

  /** §12.4: opt-in account-wide revocation after refresh-token reuse. */
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  AUTH_REVOKE_ALL_SESSIONS_ON_REUSE?: boolean;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  AUTH_REFRESH_COOKIE_ENABLED?: boolean;

  @IsString()
  @IsNotEmpty()
  AUTH_REFRESH_COOKIE_NAME: string = 'buildora_refresh';

  @IsString()
  @IsNotEmpty()
  AUTH_REFRESH_COOKIE_PATH: string = '/api/v1/auth';

  @IsIn(['strict', 'lax', 'none'])
  AUTH_REFRESH_COOKIE_SAME_SITE: 'strict' | 'lax' | 'none' = 'strict';

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  AUTH_REFRESH_COOKIE_SECURE?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(32)
  AUTH_CSRF_SECRET?: string;

  @IsString()
  @IsNotEmpty()
  AUTH_TRUSTED_ORIGINS: string = 'http://localhost:5173';

  @IsIn(['memory', 'postgres'])
  AUTH_RATE_LIMIT_STORE: 'memory' | 'postgres' = 'memory';

  @IsOptional()
  @IsString()
  @MinLength(32)
  AUTH_RATE_LIMIT_HASH_SECRET?: string;

  @IsString()
  @IsNotEmpty()
  WEB_APP_URL: string = 'http://localhost:5173';

  /** Payment provider selection. mock remains the default for deterministic tests. */
  @IsOptional()
  @IsIn(['mock', 'stripe'])
  PAYMENT_PROVIDER?: 'mock' | 'stripe';

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  STRIPE_SECRET_KEY?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  STRIPE_PUBLISHABLE_KEY?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  STRIPE_WEBHOOK_SECRET?: string;

  /** Dedicated secret for the background-job worker trigger endpoint. */
  @IsOptional()
  @IsString()
  @MinLength(32)
  JOB_WORKER_SECRET?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  JOB_WORKER_MAX_RUNTIME_MS?: number;

  @IsIn(['console', 'brevo'])
  EMAIL_PROVIDER: 'console' | 'brevo' = 'console';

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  BREVO_API_KEY?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  EMAIL_FROM_ADDRESS?: string;

  @IsString()
  @IsNotEmpty()
  EMAIL_FROM_NAME: string = 'Buildora';

  @Type(() => Number)
  @IsInt()
  @Min(1000)
  EMAIL_TIMEOUT_MS: number = 5000;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  EMAIL_RETRY_ATTEMPTS: number = 2;

  @Type(() => Number)
  @IsInt()
  @Min(100)
  EMAIL_RETRY_BASE_DELAY_MS: number = 500;
}

function flattenValidationErrors(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const path = parent ? `${parent}.${error.property}` : error.property;
    const ownMessages = Object.values(error.constraints ?? {}).map(
      (message) => `${path}: ${message}`,
    );

    return [...ownMessages, ...flattenValidationErrors(error.children ?? [], path)];
  });
}

function parseOrigins(rawValue: string): string[] {
  return rawValue
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/**
 * Origins are compared exactly by the later Origin checks, so entries must be
 * canonical absolute http(s) origins: no path, query, fragment, trailing slash,
 * credentials, or wildcard.
 */
function isAbsoluteHttpOrigin(value: string): boolean {
  if (value.includes('*') || value.includes('?') || value.includes('#') || value.endsWith('/')) {
    return false;
  }

  try {
    const parsed = new URL(value);

    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0 &&
      parsed.username.length === 0 &&
      parsed.password.length === 0 &&
      parsed.pathname === '/'
    );
  } catch {
    return false;
  }
}

export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
    exposeDefaultValues: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
    whitelist: true,
    forbidUnknownValues: false,
  });

  const pushError = (message: string): void => {
    const error = Object.assign(new Error(message), {
      property: message,
      constraints: { required: message },
    }) as unknown as ValidationError;
    errors.push(error);
  };

  if (validatedConfig.AUTH_SESSION_ABSOLUTE_TTL_DAYS < validatedConfig.AUTH_REFRESH_IDLE_TTL_DAYS) {
    pushError('AUTH_SESSION_ABSOLUTE_TTL_DAYS must be >= AUTH_REFRESH_IDLE_TTL_DAYS');
  }

  if (
    validatedConfig.AUTH_SESSION_TOUCH_INTERVAL_SECONDS >=
    validatedConfig.AUTH_REFRESH_IDLE_TTL_DAYS * 86_400
  ) {
    pushError(
      'AUTH_SESSION_TOUCH_INTERVAL_SECONDS must be less than AUTH_REFRESH_IDLE_TTL_DAYS × 86400',
    );
  }

  if (
    validatedConfig.AUTH_FORGOT_PASSWORD_FLOOR_MS + validatedConfig.AUTH_FORGOT_PASSWORD_JITTER_MS >
    5_000
  ) {
    pushError('AUTH_FORGOT_PASSWORD_FLOOR_MS + AUTH_FORGOT_PASSWORD_JITTER_MS must be <= 5000');
  }

  // The dummy hash must use the same Argon2id costs as real hashes, otherwise
  // unknown-email verification would have a measurably different latency.
  const dummyHash = validatedConfig.AUTH_LOGIN_DUMMY_HASH ?? AUTH_DUMMY_PASSWORD_HASH;
  const dummyParameters = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(dummyHash);

  if (!dummyParameters) {
    pushError('AUTH_LOGIN_DUMMY_HASH must be a valid Argon2id hash');
  } else {
    const [memoryKiB, timeCost, parallelism] = dummyParameters.slice(1).map(Number);

    if (
      memoryKiB !== validatedConfig.ARGON2_MEMORY_KIB ||
      timeCost !== validatedConfig.ARGON2_TIME_COST ||
      parallelism !== validatedConfig.ARGON2_PARALLELISM
    ) {
      pushError(
        'AUTH_LOGIN_DUMMY_HASH must use the configured ARGON2_MEMORY_KIB, ARGON2_TIME_COST and ARGON2_PARALLELISM',
      );
    }
  }

  const isProduction = validatedConfig.NODE_ENV === NodeEnvironment.Production;
  const cookieEnabled = validatedConfig.AUTH_REFRESH_COOKIE_ENABLED ?? !isProduction;
  const trustedOrigins = parseOrigins(validatedConfig.AUTH_TRUSTED_ORIGINS);

  if (trustedOrigins.length === 0) {
    pushError('AUTH_TRUSTED_ORIGINS must list at least one origin');
  } else if (trustedOrigins.some((origin) => !isAbsoluteHttpOrigin(origin))) {
    pushError(
      'AUTH_TRUSTED_ORIGINS entries must be absolute http(s) origins with no path, trailing slash, credentials, or wildcard',
    );
  }

  if (!isAbsoluteHttpOrigin(validatedConfig.WEB_APP_URL)) {
    pushError(
      'WEB_APP_URL must be an absolute http(s) origin with no path, trailing slash, credentials, or wildcard',
    );
  }

  if (validatedConfig.EMAIL_PROVIDER === 'brevo') {
    if (!validatedConfig.BREVO_API_KEY) {
      pushError('BREVO_API_KEY is required when EMAIL_PROVIDER=brevo');
    }

    if (!validatedConfig.EMAIL_FROM_ADDRESS) {
      pushError('EMAIL_FROM_ADDRESS is required when EMAIL_PROVIDER=brevo');
    }
  } else if (isProduction) {
    pushError('EMAIL_PROVIDER=brevo is required in production');
  }

  if (cookieEnabled) {
    if (!validatedConfig.AUTH_CSRF_SECRET) {
      pushError('AUTH_CSRF_SECRET is required when refresh cookie mode is enabled');
    }

    if (
      validatedConfig.AUTH_REFRESH_COOKIE_SAME_SITE === 'none' &&
      !validatedConfig.AUTH_REFRESH_COOKIE_SECURE
    ) {
      pushError('AUTH_REFRESH_COOKIE_SECURE=true is required when SameSite=none');
    }
  }

  if (isProduction) {
    if (!Object.prototype.hasOwnProperty.call(config, 'AUTH_REFRESH_COOKIE_ENABLED')) {
      pushError('AUTH_REFRESH_COOKIE_ENABLED must be set explicitly in production');
    }

    if (cookieEnabled && validatedConfig.AUTH_REFRESH_COOKIE_SECURE !== true) {
      pushError('AUTH_REFRESH_COOKIE_SECURE=true is required in production cookie mode');
    }

    if (
      validatedConfig.AUTH_REFRESH_COOKIE_SAME_SITE === 'none' &&
      !Object.prototype.hasOwnProperty.call(config, 'AUTH_REFRESH_COOKIE_SAME_SITE')
    ) {
      pushError('AUTH_REFRESH_COOKIE_SAME_SITE must be set explicitly in production cookie mode');
    }

    if (validatedConfig.AUTH_RATE_LIMIT_STORE !== 'postgres') {
      pushError('AUTH_RATE_LIMIT_STORE=postgres is required in production');
    }

    if (!validatedConfig.AUTH_RATE_LIMIT_HASH_SECRET) {
      pushError('AUTH_RATE_LIMIT_HASH_SECRET is required in production');
    }
  }

  if (
    validatedConfig.AUTH_RATE_LIMIT_STORE === 'postgres' &&
    !validatedConfig.AUTH_RATE_LIMIT_HASH_SECRET
  ) {
    pushError('AUTH_RATE_LIMIT_HASH_SECRET is required when AUTH_RATE_LIMIT_STORE=postgres');
  }

  if (validatedConfig.PAYMENT_PROVIDER === 'stripe') {
    if (!validatedConfig.STRIPE_SECRET_KEY) {
      pushError('STRIPE_SECRET_KEY is required when PAYMENT_PROVIDER=stripe');
    }
    if (!validatedConfig.STRIPE_WEBHOOK_SECRET) {
      pushError('STRIPE_WEBHOOK_SECRET is required when PAYMENT_PROVIDER=stripe');
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${flattenValidationErrors(errors)
        .map((message) => `  - ${message}`)
        .join('\n')}`,
    );
  }

  return validatedConfig;
}
