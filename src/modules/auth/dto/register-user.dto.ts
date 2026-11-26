import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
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

export class RegisterUserDto {
  @ApiProperty({
    example: 'Buyer@Example.com',
    description: 'Mailbox address; canonicalized before validation and persistence.',
  })
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  email!: string;

  @ApiProperty({ example: 'Alice', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Nakamura', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({
    example: 'a-long-passphrase-2026',
    description: '12–128 Unicode code points after NFC normalization; never trimmed.',
  })
  @IsString()
  @IsValidPassword()
  password!: string;
}
