import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { normalizeEmail } from '../../auth/email-normalizer.js';
import { IsCanonicalEmail } from '../../auth/validators/canonical-email.validator.js';

function normalizeText(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  return value.normalize('NFC').trim();
}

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

/** Exactly four accepted properties; the global whitelist rejects everything else. */
export class CreateVendorDto {
  @ApiProperty({
    example: 'Example Market',
    description: 'NFC-normalized and trimmed before validation; internal whitespace is preserved.',
    maxLength: 160,
  })
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiProperty({
    example: 'Construction materials and finishing products.',
    description: 'NFC-normalized and trimmed before validation when supplied.',
    required: false,
    maxLength: 4000,
    nullable: false,
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @Transform(({ value }) => normalizeText(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description?: string;

  @ApiProperty({
    example: 'contact@example.test',
    description: 'Canonical ASCII business contact address; never an identity or login field.',
    required: false,
    nullable: false,
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @Transform(({ value }) => canonicalizeEmail(value))
  @IsCanonicalEmail()
  contactEmail?: string;

  @ApiProperty({
    example: '+12025550123',
    description: 'Canonical E.164 business contact number when supplied.',
    required: false,
    nullable: false,
    maxLength: 32,
  })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  @MaxLength(32)
  phone?: string;
}
