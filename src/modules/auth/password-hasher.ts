import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash as argon2Hash, type Algorithm, verify as argon2Verify } from '@node-rs/argon2';
import type { Argon2Config } from '../../config/configuration.js';
import { normalizePassword } from './password-policy.js';

/** @node-rs/argon2's Algorithm.Argon2id discriminant. */
const ARGON2_ID_ALGORITHM = 2 as Algorithm;

@Injectable()
export class PasswordHasher {
  private readonly options: {
    algorithm: Algorithm;
    memoryCost: number;
    timeCost: number;
    parallelism: number;
  };

  constructor(configService: ConfigService) {
    const config = configService.getOrThrow<Argon2Config>('auth.argon2');

    this.options = {
      algorithm: ARGON2_ID_ALGORITHM,
      memoryCost: config.memoryKiB,
      timeCost: config.timeCost,
      parallelism: config.parallelism,
    };
  }

  async hash(password: string): Promise<string> {
    const normalized = normalizePassword(password);
    return argon2Hash(normalized, this.options);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    const normalized = normalizePassword(password);
    return argon2Verify(passwordHash, normalized);
  }
}
