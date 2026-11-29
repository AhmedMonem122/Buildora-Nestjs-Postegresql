import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { normalizeEmail } from '../email-normalizer.js';
import { IsCanonicalEmail } from '../validators/canonical-email.validator.js';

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
 * §12.6: the only client input for password recovery is one canonical mailbox
 * address. The response never indicates whether that address has an account.
 */
export class ForgotPasswordDto {
  @ApiProperty({
    example: 'Buyer@Example.com',
    description: 'Mailbox address; canonicalized before lookup and rate-limit keying.',
  })
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  email!: string;
}
