import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUrl, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * §14: only these four fields may be changed through `PATCH /users/me`.
 * Global whitelist/forbidNonWhitelisted rejects every other property; the
 * service rejects a patch that contains none of them.
 */
export class UpdateUserDto {
  @ApiProperty({ example: 'Alice', maxLength: 100 })
  @ValidateIf((_user, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName?: string;

  @ApiProperty({ example: 'Nakamura', maxLength: 100 })
  @ValidateIf((_user, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName?: string;

  @ApiProperty({
    example: '+12025550123',
    description: 'E.164 when present; null clears the value.',
    maxLength: 32,
    nullable: true,
  })
  @ValidateIf((_user, value) => value !== undefined && value !== null)
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/)
  @MaxLength(32)
  phone?: string | null;

  @ApiProperty({
    example: 'https://cdn.example.test/avatars/alice.png',
    description: 'Absolute http(s) URL; null clears the value.',
    maxLength: 2048,
    nullable: true,
  })
  @ValidateIf((_user, value) => value !== undefined && value !== null)
  @IsString()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'], require_tld: false })
  @MaxLength(2048)
  avatarUrl?: string | null;
}
