import { BadRequestException, RequestMethod, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ValidationError } from 'class-validator';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, RequestHandler, Response } from 'express';
import helmet from 'helmet';
import type { HelmetOptions } from 'helmet';
import { Logger } from 'nestjs-pino';
import { REQUEST_ID_HEADER } from '../common/constants/app.constants.js';
import { ERROR_CODES } from '../common/constants/error-codes.js';
import { requestIdMiddleware } from '../common/middleware/request-id.middleware.js';
import type { ApplicationConfig, HttpConfig } from '../config/configuration.js';
import { setupSwagger } from './swagger.js';

export interface ApplicationBootstrapOptions {
  enableShutdownHooks?: boolean;
}

/**
 * Helmet ships its declarations as a CommonJS module (`index.d.cts`) while its
 * ESM entry point has no bundled types. Depending on the TypeScript version and
 * resolver, the default import is typed either as the callable factory or as
 * the whole module namespace, which breaks `helmet(...)` with TS2349. Pinning
 * the factory shape keeps the build stable across both resolutions.
 */
const helmetFactory = helmet as unknown as (options?: Readonly<HelmetOptions>) => RequestHandler;

interface ValidationDetail {
  property: string;
  constraints?: Record<string, string>;
}

/**
 * Preserves the existing envelope while giving password failures their stable
 * §12.5.2 code. `validationError.target/value` stays disabled, so no submitted
 * credential is echoed into the error body.
 */
function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  const details: ValidationDetail[] = errors.map((error) => ({
    property: error.property,
    constraints: error.constraints,
  }));
  const credentialFields = new Set(['password', 'newPassword', 'currentPassword']);
  const isPasswordFailure = errors.some((error) => credentialFields.has(error.property));

  return new BadRequestException({
    code: isPasswordFailure ? ERROR_CODES.PASSWORD_POLICY_VIOLATION : ERROR_CODES.VALIDATION_ERROR,
    message: isPasswordFailure
      ? 'Password does not satisfy the password policy.'
      : 'Validation failed.',
    details,
  });
}

/**
 * Shared bootstrap used by both the long-running local server and the Vercel
 * serverless handler. Keeping the setup in one place prevents environment
 * drift between deployments.
 */
export function configureApplication(
  app: NestExpressApplication,
  options: ApplicationBootstrapOptions = {},
): void {
  const configService = app.get(ConfigService);
  const appConfig = configService.getOrThrow<ApplicationConfig>('app');
  const httpConfig = configService.getOrThrow<HttpConfig>('http');

  app.useLogger(app.get(Logger));

  // Registered before Nest initialises its middleware so it is first in the
  // Express stack and every log line can carry the correlation id.
  app.use(requestIdMiddleware);

  app.use(
    helmetFactory({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          fontSrc: ["'self'", 'https:', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https:'],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      // Keep X-Frame-Options aligned with CSP frame-ancestors 'none'.
      frameguard: { action: 'deny' },
      strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
      dnsPrefetchControl: { allow: false },
    }),
  );

  // Authenticated and credential-bearing responses must never be stored by
  // browsers or shared caches. Public catalog GETs stay cacheable.
  app.use((request: Request, response: Response, next: () => void) => {
    const isCredentialRoute =
      request.path.startsWith(`/${appConfig.apiPrefix}/auth/`) ||
      request.path.startsWith('/auth/') ||
      request.path.startsWith(`/${appConfig.apiPrefix}/contact`) ||
      request.path.startsWith('/contact');

    if (typeof request.headers.authorization === 'string' || isCredentialRoute) {
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('Pragma', 'no-cache');
    }

    next();
  });

  app.useBodyParser('json', {
    limit: appConfig.bodyLimit,
    verify: (req: unknown, _res: unknown, buf: Buffer) => {
      (req as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  } as never);
  app.useBodyParser('urlencoded', {
    limit: appConfig.bodyLimit,
    extended: true,
    verify: (req: unknown, _res: unknown, buf: Buffer) => {
      (req as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  } as never);

  if (httpConfig.corsOrigins.length > 0) {
    app.enableCors({
      origin: httpConfig.corsOrigins,
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', REQUEST_ID_HEADER],
      exposedHeaders: [REQUEST_ID_HEADER],
      maxAge: 86_400,
    });
  }

  app.setGlobalPrefix(appConfig.apiPrefix, {
    exclude: [{ path: 'stripe/webhook', method: RequestMethod.POST }],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      validationError: { target: false, value: false },
      exceptionFactory: validationExceptionFactory,
    }),
  );

  app.disable('x-powered-by');
  app.set('trust proxy', httpConfig.trustProxy);

  if (options.enableShutdownHooks) {
    app.enableShutdownHooks();
  }

  setupSwagger(app, configService);
}
