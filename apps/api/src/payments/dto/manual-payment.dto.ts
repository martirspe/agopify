import { Type, Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import type { ManualPaymentInstructions, ManualPaymentKind } from '@agopify/contracts';

export const MANUAL_PAYMENT_KINDS = ['yape_qr', 'plin_qr', 'bank_transfer'] as const;
export const MANUAL_REVIEW_STATE = 'manual_review';

export class ManualBankAccountDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  holder!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(80)
  bank!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6,24}$/)
  account?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{20}$/)
  cci?: string;
}

export class ManualPaymentMethodDto implements Omit<ManualPaymentInstructions, 'bankAccounts'> {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ManualBankAccountDto)
  bankAccounts?: ManualBankAccountDto[];

  @IsIn(MANUAL_PAYMENT_KINDS)
  kind!: ManualPaymentKind;

  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  holder?: string;

  @IsOptional()
  @IsString()
  @MaxLength(131072)
  @Matches(/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+={0,2}$/)
  qrImage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bank?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6,24}$/)
  account?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{20}$/)
  cci?: string;
}

export class ManualPaymentSettingsDto {
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique((method: ManualPaymentMethodDto | null) => method?.kind)
  @ValidateNested({ each: true })
  @Type(() => ManualPaymentMethodDto)
  methods!: ManualPaymentMethodDto[];
}
