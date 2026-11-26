import {
  Equals,
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { PasswordByteLimit } from '../password-policy';
import { ApiProperty, OmitType } from '@nestjs/swagger';

export const TERMS_REQUIRED =
  'Debes aceptar los Términos y Condiciones para crear tu cuenta.';

export class RegisterDto {
  @ApiProperty({ example: 'ops@marca.com' })
  @IsEmail()
  @MaxLength(254)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @PasswordByteLimit()
  password!: string;

  @ApiProperty({ example: 'María Pérez' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  fullName!: string;

  @ApiProperty({ example: 'Mi Tienda' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  businessName!: string;

  @ApiProperty({
    description: 'Acceptance of the platform terms; must be true.',
    example: true,
  })
  @Equals(true, { message: TERMS_REQUIRED })
  acceptTerms!: boolean;
}

export class LoginDto {
  @ApiProperty({ example: 'ops@marca.com' })
  @IsEmail()
  @MaxLength(254)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @MaxLength(256)
  refreshToken!: string;
}

export class BrowserRefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsOptional()
  @MaxLength(256)
  refreshToken?: string;
}

export class EmailRequestDto {
  @ApiProperty()
  @IsEmail()
  @MaxLength(254)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email!: string;
}

export class PasswordlessRegisterDto extends OmitType(RegisterDto, [
  'password',
] as const) {}

export class VerifyEmailCodeDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[a-f0-9]{96}$/)
  challengeId!: string;

  @ApiProperty({ description: 'Six-digit single-use code received by email.' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Ingresa el código de 6 dígitos.' })
  code!: string;
}

export class ActionTokenDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[a-f0-9]{96}$/)
  token!: string;
}

export class ResetPasswordDto extends ActionTokenDto {
  @ApiProperty({ minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @PasswordByteLimit()
  password!: string;
}

export class GoogleStartDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessName?: string;
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;
  @IsOptional()
  @Equals(true, { message: TERMS_REQUIRED })
  acceptTerms?: boolean;
}

export class GoogleCallbackDto {
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  code?: string;
  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{96}$/)
  state?: string;
  @IsOptional()
  @IsString()
  @MaxLength(256)
  error?: string;
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  error_description?: string;
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  scope?: string;
  @IsOptional()
  @IsString()
  @MaxLength(256)
  authuser?: string;
  @IsOptional()
  @IsString()
  @MaxLength(256)
  prompt?: string;
}
