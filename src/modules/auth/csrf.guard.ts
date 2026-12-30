import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import type { AuthConfig } from '../../config/configuration.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { hashToken } from './auth-token.service.js';
import { CsrfService } from './csrf.service.js';
import { extractRefreshToken } from './refresh-credential.js';

/**
 * §12.1/§14: cookie-mode refresh requires an exact trusted Origin (or Referer
 * when Origin is absent) and a constant-time match against the CSRF token
 * derived for the session and the current refresh-token id. This guard only
 * reads state; it never consumes or rotates a token.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly auth: AuthConfig;

  constructor(
    configService: ConfigService,
    private readonly csrfService: CsrfService,
    private readonly prisma: PrismaService,
  ) {
    this.auth = configService.getOrThrow<AuthConfig>('auth');
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.auth.refreshCookie.enabled) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();

    // Mixed transports are a transport-contract violation with a documented
    // 400 response, not a CSRF failure. Let validation reject them before any
    // credential is examined.
    if (this.hasBodyCredential(request)) {
      return true;
    }

    // A request without a refresh credential has nothing to protect: let the
    // refresh service return its uniform INVALID_REFRESH_TOKEN response.
    const rawToken = extractRefreshToken(request, this.auth.refreshCookie.name);

    if (!rawToken) {
      return true;
    }

    if (!this.isTrustedOrigin(request)) {
      throw this.csrfFailure();
    }

    const presented = request.headers['x-csrf-token'];

    if (typeof presented !== 'string' || presented.length === 0) {
      throw this.csrfFailure();
    }

    const persisted = await this.prisma.sessionToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      select: { id: true, sessionId: true },
    });

    if (!persisted) {
      // An unknown token has no CSRF binding; the refresh service returns the
      // documented INVALID_REFRESH_TOKEN without consuming anything.
      return true;
    }

    if (!this.csrfService.verify(persisted.sessionId, persisted.id, presented)) {
      throw this.csrfFailure();
    }

    return true;
  }

  private hasBodyCredential(request: Request): boolean {
    const body = request.body as { refreshToken?: unknown } | undefined;

    return body !== undefined && Object.hasOwn(body, 'refreshToken');
  }

  private isTrustedOrigin(request: Request): boolean {
    const origin = request.headers.origin;

    if (typeof origin === 'string' && origin.length > 0) {
      return this.auth.trustedOrigins.includes(origin);
    }

    // Per §12.1, Referer is consulted only when Origin is absent.
    const referer = request.headers.referer;

    if (typeof referer !== 'string' || referer.length === 0) {
      return false;
    }

    try {
      return this.auth.trustedOrigins.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  private csrfFailure(): ForbiddenException {
    return new ForbiddenException({
      code: ERROR_CODES.CSRF_VALIDATION_FAILED,
      message: 'CSRF validation failed.',
    });
  }
}
