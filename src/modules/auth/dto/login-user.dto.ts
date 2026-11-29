import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString } from 'class-validator';
import { normalizeEmail } from '../email-normalizer.js';
import { IsCanonicalEmail } from '../validators/canonical-email.validator.js';
import { IsLoginPassword } from '../validators/login-password.validator.js';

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

export class LoginUserDto {
  @ApiProperty({
    example: 'Buyer@Example.com',
    description: 'Mailbox address; canonicalized before lookup.',
  })
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  email!: string;

  @ApiProperty({
    example: 'a-long-passphrase-2026',
    description: 'NFC-normalized; never trimmed; only the 128-code-point cap is enforced on login.',
  })
  @IsString()
  @IsLoginPassword()
  password!: string;
}
