import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

/**
 * §12.7 identifies the request only as `body.token`. The smallest strict
 * contract is one 32-byte base64url opaque value; extra properties are rejected
 * by the global ValidationPipe.
 */
export class VerifyEmailDto {
  @ApiProperty({
    example: 'opaque-base64url-verification-token',
    pattern: '^[A-Za-z0-9_-]{43}$',
    description: 'The single-use email-verification token from the email link.',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;
}
