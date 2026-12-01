import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AccountPassword } from '../../auth/password-policy';

export class UpdateAccountDto {
  @ApiProperty({ example: 'María Pérez' })
  @IsString()
  @MinLength(2, { message: 'Escribe tu nombre.' })
  @MaxLength(120, { message: 'Tu nombre puede tener hasta 120 caracteres.' })
  fullName!: string;
}

export class ChangePasswordDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Escribe tu contraseña actual.' })
  @MaxLength(128)
  currentPassword?: string;

  @ApiProperty({ minLength: 15, maxLength: 128 })
  @IsString()
  @MaxLength(256)
  @AccountPassword()
  newPassword!: string;

  @ApiPropertyOptional({ description: 'Session-bound challenge for first password setup.' })
  @IsOptional() @IsString() @Matches(/^[a-f0-9]{96}$/)
  challengeId?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Matches(/^\d{6}$/)
  code?: string;

  @ApiPropertyOptional({ description: 'Refresh token of this device; its session stays open.' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  refreshToken?: string;
}

export class RevokeSessionsDto {
  @ApiProperty({ description: 'Refresh token of this device; its session stays open.' })
  @IsString()
  @IsOptional()
  @MaxLength(256)
  refreshToken?: string;
}
