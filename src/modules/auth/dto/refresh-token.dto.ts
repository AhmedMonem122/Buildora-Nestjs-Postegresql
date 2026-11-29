import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/**
 * Body-mode carries exactly one optional `refreshToken`; cookie mode sends an
 * empty body. The transport rule is enforced by the controller because the
 * server-selected mode is not a client input.
 */
export class RefreshTokenDto {
  @ApiPropertyOptional({
    example: 'opaque-base64url-refresh-token',
    description: 'Required only when AUTH_REFRESH_COOKIE_ENABLED=false.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
