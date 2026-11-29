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
 * The smallest strict resend contract: one canonical mailbox address. All
 * authorization comes from the verified access token, never from this body.
 */
export class ResendVerificationDto {
  @ApiProperty({
    example: 'Buyer@Example.com',
    description: 'Mailbox address; canonicalized with the registration policy.',
  })
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  email!: string;
}
