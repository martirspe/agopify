import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PREPAY_OPTIONS } from '../billing/plan-catalog';

export class PlatformListDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional()
  @IsIn(['active', 'trial', 'expired', 'suspended'])
  state?: string;
}

export class PlatformReasonDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(8)
  @MaxLength(300)
  reason!: string;
}

export class PlatformSuspensionDto extends PlatformReasonDto {
  @IsBoolean() suspended!: boolean;
}

export class PlatformRecoveryDto extends PlatformReasonDto {}

export class PlatformTrialDto extends PlatformReasonDto {
  /** Prevent applying an activation after the reviewed subscription changed. */
  @IsISO8601({ strict: true, strictSeparator: true })
  expectedUpdatedAt!: string;
}

export class PlatformActivationDto extends PlatformTrialDto {
  @IsIn(['transfer', 'courtesy']) kind!: 'transfer' | 'courtesy';
  @IsIn(['START', 'GROW', 'SCALE', 'LEAD', 'ENTERPRISE']) planTier!:
    'START' | 'GROW' | 'SCALE' | 'LEAD' | 'ENTERPRISE';
  @IsIn(PREPAY_OPTIONS.map(({ months }) => months)) months!: number;
  @IsInt() @Min(0) @Max(2147483647) amountCents!: number;
  @IsIn(['PEN']) currency!: 'PEN';
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9/_-]{5,99}$/)
  reference!: string;
  @IsISO8601({ strict: true, strictSeparator: true }) paidAt!: string;
}

export class PlatformOperatorDto extends PlatformReasonDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsIn(['ADMIN', 'SUPERADMIN', 'REVOKE']) role!:
    'ADMIN' | 'SUPERADMIN' | 'REVOKE';
  @IsOptional() @IsString() @MinLength(12) @MaxLength(72) password?: string;
  @IsOptional() @IsString() @MaxLength(100) fullName?: string;
}
