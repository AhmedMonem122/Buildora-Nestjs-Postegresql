import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { IsCurrentPassword } from '../../auth/validators/current-password.validator.js';

/** §12.8: self-deactivation is a credential-confirmed status change, not a delete. */
export class DeactivateUserDto {
  @ApiProperty({
    example: 'a-long-current-passphrase',
    description: 'NFC-normalized; never trimmed; only the 128-code-point cap is enforced.',
  })
  @IsString()
  @IsCurrentPassword()
  currentPassword!: string;
}
