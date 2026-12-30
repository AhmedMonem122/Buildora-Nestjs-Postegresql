import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * `avatarUrl` accepts either an absolute http(s) URL (legacy/external image)
 * or a storage path returned by `POST /storage/upload` for the current user.
 * Ownership of a storage path is verified in `UserService.updateProfile`.
 */
export const AVATAR_VALUE_PATTERN =
  /^(?:https?:\/\/\S+|users\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+)$/;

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
    example: 'users/01900000-0000-7000-8000-000000000001/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0-avatar.png',
    description:
      'Storage path returned by POST /storage/upload (preferred) or an absolute http(s) URL; null clears the value and removes the previous uploaded avatar.',
    maxLength: 2048,
    nullable: true,
  })
  @ValidateIf((_user, value) => value !== undefined && value !== null)
  @IsString()
  @Matches(AVATAR_VALUE_PATTERN, {
    message: 'avatarUrl must be an http(s) URL or a storage path returned by the upload endpoint.',
  })
  @MaxLength(2048)
  avatarUrl?: string | null;
}
