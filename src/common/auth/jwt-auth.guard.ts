import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { errors, jwtVerify } from 'jose';
import { ERROR_CODES } from '../constants/error-codes.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { JwtConfig } from '../../config/configuration.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';
import { ALLOW_REVOKED_SESSION_KEY } from './allow-revoked-session.decorator.js';

/**
 * §12.1/§12.5.1: verifies the Bearer access token, then loads the session it
 * names. Every route stays strict except `POST /auth/logout`, which carries a
 * handler-level `@AllowRevokedSession()` marker for bounded idempotency.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly config: JwtConfig;
  private readonly secretKey: Uint8Array;

  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {
    this.config = configService.getOrThrow<JwtConfig>('auth.jwt');
    this.secretKey = new TextEncoder().encode(this.config.secret);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType<'http' | 'ws' | 'rpc'>() !== 'http') {
      return true;
    }

    const handler = context.getHandler();

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, context.getClass()])) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractBearerToken(request);

    if (!token) {
      throw this.invalidAccessToken();
    }

    let payload: Record<string, unknown>;

    try {
      const verified = await jwtVerify(token, this.secretKey, {
        algorithms: ['HS256'],
        issuer: this.config.issuer,
        audience: this.config.audience,
      });
      payload = verified.payload;
    } catch (error) {
      if (error instanceof errors.JWTExpired) {
        throw this.expiredAccessToken();
      }

      throw this.invalidAccessToken();
    }

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      payload.typ !== 'access'
    ) {
      throw this.invalidAccessToken();
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sid },
      select: {
        userId: true,
        revokedAt: true,
        expiresAt: true,
        absoluteExpiresAt: true,
      },
    });

    if (!session || session.userId !== payload.sub) {
      throw this.sessionRevoked();
    }

    const allowRevokedSession =
      this.reflector.get<boolean>(ALLOW_REVOKED_SESSION_KEY, handler) === true;

    if (!allowRevokedSession) {
      const now = Date.now();

      if (session.revokedAt !== null) {
        throw this.sessionRevoked();
      }

      if (session.expiresAt.getTime() <= now || session.absoluteExpiresAt.getTime() <= now) {
        throw this.sessionExpired();
      }
    }

    request.user = { userId: payload.sub, sessionId: payload.sid };

    return true;
  }

  private extractBearerToken(request: Request): string | undefined {
    const header = request.headers.authorization;

    if (typeof header !== 'string') {
      return undefined;
    }

    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());

    return match?.[1];
  }

  private invalidAccessToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.INVALID_ACCESS_TOKEN,
      message: 'The access token is invalid.',
    });
  }

  private expiredAccessToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.ACCESS_TOKEN_EXPIRED,
      message: 'The access token has expired.',
    });
  }

  private sessionRevoked(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.SESSION_REVOKED,
      message: 'The session is no longer active.',
    });
  }

  private sessionExpired(): UnauthorizedException {
    return new UnauthorizedException({
      code: ERROR_CODES.SESSION_EXPIRED,
      message: 'The session has expired.',
    });
  }
}
