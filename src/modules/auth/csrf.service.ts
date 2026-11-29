import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthConfig } from '../../config/configuration.js';

@Injectable()
export class CsrfService {
  private readonly secret?: string;

  constructor(configService: ConfigService) {
    this.secret = configService.getOrThrow<AuthConfig>('auth').csrfSecret;
  }

  /**
   * §12.1/F1: the CSRF value is derived from the session and current refresh
   * token id. It is returned in the response body, never stored in a cookie.
   */
  derive(sessionId: string, refreshTokenId: string): string {
    if (!this.secret) {
      throw new Error('AUTH_CSRF_SECRET is required for cookie-mode authentication.');
    }

    return createHmac('sha256', this.secret)
      .update(`${sessionId}.${refreshTokenId}`)
      .digest('base64url');
  }

  /** §12.1: compare the header with the server-derived token in constant time. */
  verify(sessionId: string, refreshTokenId: string, presented: string): boolean {
    const expected = this.derive(sessionId, refreshTokenId);
    const expectedBuffer = Buffer.from(expected);
    const presentedBuffer = Buffer.from(presented);

    return (
      expectedBuffer.length === presentedBuffer.length &&
      timingSafeEqual(expectedBuffer, presentedBuffer)
    );
  }
}
