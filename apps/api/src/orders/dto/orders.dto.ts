import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SetOrderInternalNoteDto {
  @ApiProperty({ maxLength: 2000, description: 'Internal note. Send an empty string to clear it.' })
  @IsString()
  @MaxLength(2000)
  text!: string;
}

export class SetOrderArchivedDto {
  @ApiProperty()
  @IsBoolean()
  archived!: boolean;
}

export class RefundRemainingDto {
  @ApiProperty({ description: 'Confirmed cumulative refund shown to the operator, in cents.' })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  expectedRefundedCents!: number;
}

export class CustomOrderItemDto {
  @ApiProperty()
  @IsBoolean()
  taxable!: boolean;

  @ApiProperty()
  @IsBoolean()
  physical!: boolean;

  @ApiPropertyOptional({ description: 'Weight in whole grams, for physical items only' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  weightGrams?: number;
}

export class CreateOrderItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  productId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiProperty({ example: 'Polo básico' })
  @IsString()
  @MinLength(1)
  title!: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty({ example: 8900, description: 'Unit price in cents' })
  @IsInt()
  @Min(0)
  unitCents!: number;

  @ApiPropertyOptional({ type: CustomOrderItemDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CustomOrderItemDto)
  customItem?: CustomOrderItemDto;
}

export class CreateOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conversationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerPhone?: string;

  @ApiPropertyOptional({ example: 'PEN' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiProperty({ type: [CreateOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];

  @ApiPropertyOptional({
    description: 'Create Mercado Pago (or mock) payment link after order',
  })
  @IsOptional()
  @IsBoolean()
  createPaymentLink?: boolean;

  @ApiPropertyOptional({
    description: 'Post the payment link into the linked conversation',
  })
  @IsOptional()
  @IsBoolean()
  sendLinkToChat?: boolean;
}

export class UpdateOrderStatusDto {
  @ApiProperty({
    enum: [
      'DRAFT',
      'PENDING_PAYMENT',
      'PAID',
      'FULFILLING',
      'SHIPPED',
      'COMPLETED',
      'CANCELLED',
    ],
  })
  @IsString()
  @IsIn([
    'DRAFT',
    'PENDING_PAYMENT',
    'PAID',
    'FULFILLING',
    'SHIPPED',
    'COMPLETED',
    'CANCELLED',
  ])
  status!:
    | 'DRAFT'
    | 'PENDING_PAYMENT'
    | 'PAID'
    | 'FULFILLING'
    | 'SHIPPED'
    | 'COMPLETED'
    | 'CANCELLED';

  @ApiPropertyOptional({ description: 'Courier tracking code; required to ship a home delivery' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  trackingCode?: string;
}

export class ReconcileOrderDto {
  @ApiPropertyOptional({ example: 'ORD01JABCDEF', description: 'Mercado Pago order reference' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerOrderId?: string;
}

export class CreatePaymentLinkDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  sendLinkToChat?: boolean;
}
