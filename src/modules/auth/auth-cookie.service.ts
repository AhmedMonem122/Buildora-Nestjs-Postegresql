import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { AuthConfig } from '../../config/configuration.js';

@Injectable()
export class AuthCookieService {
  private readonly config: AuthConfig['refreshCookie'];

  constructor(configService: ConfigService) {
    this.config = configService.getOrThrow<AuthConfig>('auth').refreshCookie;
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  get cookieName(): string {
    return this.config.name;
  }

  /**
   * §12.1: HttpOnly, host-only, Path=/api/v1/auth, SameSite from validated
   * configuration, Secure in production, and Max-Age equal to the idle TTL.
   */
  setRefreshToken(response: Response, token: string, maxAgeSeconds: number): void {
    response.cookie(this.config.name, token, {
      httpOnly: true,
      secure: this.config.secure,
      sameSite: this.config.sameSite,
      path: this.config.path,
      maxAge: maxAgeSeconds * 1000,
    });
  }

  /** §12.1: reuse detection clears the cookie with the same attributes. */
  clearRefreshToken(response: Response): void {
    response.cookie(this.config.name, '', {
      httpOnly: true,
      secure: this.config.secure,
      sameSite: this.config.sameSite,
      path: this.config.path,
      maxAge: 0,
    });
  }
}
