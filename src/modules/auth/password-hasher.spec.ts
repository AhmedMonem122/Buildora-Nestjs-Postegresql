import type { ConfigService } from '@nestjs/config';
import { AUTH_DUMMY_PASSWORD_HASH } from '../../common/constants/auth.constants.js';
import { PasswordHasher } from './password-hasher.js';

function createHasher(): PasswordHasher {
  const configService = {
    getOrThrow: vi.fn().mockReturnValue({
      argon2: {
        memoryKiB: 8192,
        timeCost: 1,
        parallelism: 1,
      },
      loginDummyHash: AUTH_DUMMY_PASSWORD_HASH,
    }),
  } as unknown as ConfigService;

  return new PasswordHasher(configService);
}

describe('PasswordHasher', () => {
  it('creates distinct Argon2id PHC hashes that contain no plaintext', async () => {
    const hasher = createHasher();
    const password = 'a-long-passphrase-2026';

    const first = await hasher.hash(password);
    const second = await hasher.hash(password);

    expect(first).toMatch(/^\$argon2id\$/);
    expect(second).toMatch(/^\$argon2id\$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain(password);
  });

  it('verifies the correct password and rejects an incorrect one', async () => {
    const hasher = createHasher();
    const passwordHash = await hasher.hash('correct horse battery staple');

    await expect(hasher.verify(passwordHash, 'correct horse battery staple')).resolves.toBe(true);
    await expect(hasher.verify(passwordHash, 'wrong horse battery staple')).resolves.toBe(false);
  });

  it('does not hash a password that violates the policy', async () => {
    const hasher = createHasher();

    await expect(hasher.hash('too-short')).rejects.toThrow(/password policy/i);
  });

  it('verifies unknown-email input against the preconfigured dummy hash', async () => {
    const hasher = createHasher();

    await expect(hasher.verifyAgainstDummyHash('any submitted value')).resolves.toBe(false);
    await expect(hasher.verifyAgainstDummyHash('a'.repeat(129))).rejects.toThrow(
      /password policy/i,
    );
  });
});
