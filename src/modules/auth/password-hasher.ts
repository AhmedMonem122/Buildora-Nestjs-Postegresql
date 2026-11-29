import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash as argon2Hash, type Algorithm, verify as argon2Verify } from '@node-rs/argon2';
import type { AuthConfig } from '../../config/configuration.js';
import { normalizeLoginPassword, normalizePassword } from './password-policy.js';

/** @node-rs/argon2's Algorithm.Argon2id discriminant. */
const ARGON2_ID_ALGORITHM = 2 as Algorithm;

interface Argon2Options {
  algorithm: Algorithm;
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

@Injectable()
export class PasswordHasher {
  private readonly options: Argon2Options;
  private readonly dummyHash: string;

  constructor(configService: ConfigService) {
    const auth = configService.getOrThrow<AuthConfig>('auth');
    const config = auth.argon2;

    this.options = {
      algorithm: ARGON2_ID_ALGORITHM,
      memoryCost: config.memoryKiB,
      timeCost: config.timeCost,
      parallelism: config.parallelism,
    };
    this.dummyHash = auth.loginDummyHash;
  }

  async hash(password: string): Promise<string> {
    const normalized = normalizePassword(password);
    return argon2Hash(normalized, this.options);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    const normalized = normalizePassword(password);
    return argon2Verify(passwordHash, normalized);
  }

  /**
   * Login verification deliberately skips the registration acceptance policy
   * (§12.5.2) but still applies NFC and uses the same Argon2id parameters.
   */
  async verifyLogin(passwordHash: string, password: string): Promise<boolean> {
    const normalized = normalizeLoginPassword(password);
    return argon2Verify(passwordHash, normalized);
  }

  /**
   * Unknown emails are verified against a preconfigured, valid Argon2id hash
   * so their response time matches the wrong-password path (§12.2).
   */
  async verifyAgainstDummyHash(password: string): Promise<boolean> {
    return this.verifyLogin(this.dummyHash, password);
  }
}
