import { createHmac } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { AuthConfig, RateLimitConfig } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { hashToken, isOpaqueToken } from '../../modules/auth/auth-token.service.js';
import { normalizeEmail } from '../../modules/auth/email-normalizer.js';
import { extractRefreshToken } from '../../modules/auth/refresh-credential.js';
import {
  FAIL_CLOSED_RATE_LIMIT_METADATA_KEY,
  RATE_LIMIT_METADATA_KEY,
  RATE_LIMIT_TARGETS_METADATA_KEY,
  SKIP_RATE_LIMIT_METADATA_KEY,
  type RateLimitOptions,
  type RateLimitSubject,
  type RateLimitTarget,
} from './rate-limit.decorator.js';
import { RateLimitStore, type RateLimitDecision } from './rate-limit.store.js';

interface CounterDecision extends RateLimitDecision {
  scope: string;
  subject: string;
  options: RateLimitOptions;
}

/**
 * Applies the fixed-window rate limit to every HTTP route.
 *
 * Route-level `@RateLimit()` wins over the global configuration. A route may
 * instead declare several cumulative `@RateLimitTargets()`; login uses that
 * path for simultaneous per-IP and per-canonical-email limits. Every counter
 * is consumed through the same injected `RateLimitStore`, and keys contain
 * only an HMAC of the subject as required by §12.10.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly defaultOptions: RateLimitOptions;
  private readonly hashSecret: string | undefined;

  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const config = this.configService.getOrThrow<RateLimitConfig>('rateLimit');
    const auth = this.configService.getOrThrow<AuthConfig>('auth');

    this.defaultOptions = { limit: config.max, windowMs: config.windowMs };
    this.hashSecret = auth.rateLimitHashSecret;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType<'http' | 'ws' | 'rpc'>() !== 'http') {
      return true;
    }

    const handler = context.getHandler();
    const controller = context.getClass();
    const metadataTargets = [handler, controller];

    const isSkipped = this.reflector.getAllAndOverride<boolean>(
      SKIP_RATE_LIMIT_METADATA_KEY,
      metadataTargets,
    );

    if (isSkipped) {
      return true;
    }

    const failClosed =
      this.reflector.getAllAndOverride<boolean>(
        FAIL_CLOSED_RATE_LIMIT_METADATA_KEY,
        metadataTargets,
      ) === true;

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    try {
      const decisions = await this.consumeCounters(context, request);
      const allowed = decisions.every((decision) => decision.allowed);
      const now = Date.now();
      const limit = Math.min(...decisions.map((decision) => decision.limit));
      const remaining = Math.min(...decisions.map((decision) => decision.remaining));
      const resetSeconds = Math.max(
        1,
        Math.ceil((Math.max(...decisions.map((decision) => decision.resetAt)) - now) / 1000),
      );

      response.setHeader('RateLimit-Limit', String(limit));
      response.setHeader('RateLimit-Remaining', String(remaining));
      response.setHeader('RateLimit-Reset', String(resetSeconds));

      if (!allowed) {
        response.setHeader('Retry-After', String(resetSeconds));

        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Too many requests. Please try again later.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (failClosed) {
        throw new ServiceUnavailableException('Rate limiter is unavailable.');
      }

      // Non-credential reads stay available when the limiter is degraded.
      return true;
    }
  }

  private async consumeCounters(
    context: ExecutionContext,
    request: Request,
  ): Promise<CounterDecision[]> {
    const secret = this.hashSecret;

    if (!secret) {
      throw new Error('Rate-limit hash secret is not configured.');
    }

    const handler = context.getHandler();
    const controller = context.getClass();
    const targets = this.reflector.getAllAndOverride<readonly RateLimitTarget[] | undefined>(
      RATE_LIMIT_TARGETS_METADATA_KEY,
      [handler, controller],
    );

    if (targets && targets.length > 0) {
      return Promise.all(
        targets.map(async (target) =>
          this.consume(
            target.scope,
            await this.resolveSubject(request, target.subject),
            target,
            secret,
          ),
        ),
      );
    }

    const override = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_METADATA_KEY,
      [handler, controller],
    );
    const options = override ?? this.defaultOptions;

    return [
      await this.consume(
        `route:${controller.name}.${handler.name}`,
        this.resolveClientIp(request),
        options,
        secret,
      ),
    ];
  }

  private async consume(
    scope: string,
    subject: string,
    options: RateLimitOptions,
    secret: string,
  ): Promise<CounterDecision> {
    const subjectHash = createHmac('sha256', secret).update(subject).digest('hex');
    const key = `${scope}:${options.windowMs}:${subjectHash}`;
    const decision = await this.store.consume(key, options.limit, options.windowMs);

    return { scope, subject, options, ...decision };
  }

  private async resolveSubject(request: Request, subject: RateLimitSubject): Promise<string> {
    if (subject === 'ip') {
      return this.resolveClientIp(request);
    }

    if (subject === 'session-token') {
      return this.resolveSessionSubject(request);
    }

    if (subject === 'body.token') {
      const rawToken = (request.body as { token?: unknown } | undefined)?.token;

      // Malformed values are rejected by DTO validation; grouping them keeps
      // arbitrary client input from creating unbounded counters. Valid tokens
      // are reduced to their SHA-256 hash before the shared HMAC step.
      return isOpaqueToken(rawToken) ? hashToken(rawToken) : 'invalid-token';
    }

    if (subject === 'auth.user') {
      const user = (request as Request & { user?: AuthenticatedUser }).user;

      return user?.userId ?? 'unauthenticated';
    }

    const rawEmail = (request.body as { email?: unknown } | undefined)?.email;

    if (typeof rawEmail !== 'string') {
      return 'invalid-email';
    }

    try {
      return normalizeEmail(rawEmail);
    } catch {
      // Invalid input cannot have a canonical form and is rejected by DTO
      // validation. Group these attempts under one non-reversible subject so
      // arbitrary bad values cannot create unlimited counters.
      return 'invalid-email';
    }
  }

  /**
   * §12.10 requires a per-session refresh counter. The cookie never exposes a
   * session id, so the guard resolves it from the already-presented refresh
   * token hash. Unknown tokens are grouped under their own irreversible
   * subject; the lookup never authorizes or consumes the token.
   */
  private async resolveSessionSubject(request: Request): Promise<string> {
    const auth = this.configService.getOrThrow<AuthConfig>('auth');
    const cookieEnabled = auth.refreshCookie?.enabled === true;
    const cookieName = cookieEnabled ? auth.refreshCookie.name : undefined;
    const rawToken = extractRefreshToken(request, cookieName);

    if (!rawToken) {
      return 'missing-session';
    }

    const tokenHash = hashToken(rawToken);
    const persisted = await this.prisma.sessionToken?.findUnique({
      where: { tokenHash },
      select: { sessionId: true },
    });

    return persisted?.sessionId ?? `unknown:${tokenHash}`;
  }

  private resolveClientIp(request: Request): string {
    return request.ip ?? request.socket.remoteAddress ?? 'unknown';
  }
}
