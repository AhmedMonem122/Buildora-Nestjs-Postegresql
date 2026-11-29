import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { normalizeEmail } from '../email-normalizer.js';
import { IsCanonicalEmail } from '../validators/canonical-email.validator.js';
import { IsValidPassword } from '../validators/password-policy.validator.js';

function canonicalizeEmail(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return normalizeEmail(value);
  } catch {
    return value;
  }
}

/**
 * §12.6/§12.10: the email is the canonical rate-limit target, the token is the
 * single-use reset credential, and the new password follows §12.5.2.
 */
export class ResetPasswordDto {
  @ApiProperty({
    example: 'Buyer@Example.com',
    description: 'Mailbox address; canonicalized for the per-email rate limit.',
  })
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  email!: string;

  @ApiProperty({
    example: 'opaque-base64url-password-reset-token',
    pattern: '^[A-Za-z0-9_-]{43}$',
    description: 'The single-use password-reset token from the email link.',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;

  @ApiProperty({
    example: 'a-new-long-passphrase-2026',
    description: 'NFC-normalized; never trimmed; 12–128 Unicode code points.',
  })
  @IsString()
  @IsValidPassword()
  newPassword!: string;
}
