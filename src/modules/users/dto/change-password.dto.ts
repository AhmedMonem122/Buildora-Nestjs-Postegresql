import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { IsCurrentPassword } from '../../auth/validators/current-password.validator.js';
import { IsValidPassword } from '../../auth/validators/password-policy.validator.js';

/**
 * §12.5/§12.5.2: the current credential is only length-capped; the replacement
 * must satisfy the full acceptance policy.
 */
export class ChangePasswordDto {
  @ApiProperty({
    example: 'a-long-current-passphrase',
    description: 'NFC-normalized; never trimmed; only the 128-code-point cap is enforced.',
  })
  @IsString()
  @IsCurrentPassword()
  currentPassword!: string;

  @ApiProperty({
    example: 'a-new-long-passphrase-2026',
    description: 'NFC-normalized; never trimmed; 12–128 Unicode code points.',
  })
  @IsString()
  @IsValidPassword()
  newPassword!: string;
}
