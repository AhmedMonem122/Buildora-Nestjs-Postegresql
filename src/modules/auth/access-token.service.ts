import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import type { JwtConfig } from '../../config/configuration.js';

export interface IssuedAccessToken {
  token: string;
  expiresIn: number;
}

@Injectable()
export class AccessTokenService {
  private readonly secretKey: Uint8Array;
  private readonly config: JwtConfig;

  constructor(configService: ConfigService) {
    this.config = configService.getOrThrow<JwtConfig>('auth.jwt');
    this.secretKey = new TextEncoder().encode(this.config.secret);
  }

  /** §12.1: HS256 access JWT with no role, vendor, or permission claims. */
  async issue(userId: string, sessionId: string): Promise<IssuedAccessToken> {
    const issuedAtSeconds = Math.floor(Date.now() / 1000);
    const expiresAtSeconds = issuedAtSeconds + this.config.accessTokenTtlSeconds;

    const token = await new SignJWT({
      sub: userId,
      sid: sessionId,
      typ: 'access',
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(this.config.issuer)
      .setAudience(this.config.audience)
      .setIssuedAt(issuedAtSeconds)
      .setExpirationTime(expiresAtSeconds)
      .sign(this.secretKey);

    return { token, expiresIn: this.config.accessTokenTtlSeconds };
  }
}
