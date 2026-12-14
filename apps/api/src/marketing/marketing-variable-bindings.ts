import { BadRequestException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import {
  IsIn,
  IsInt,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export const variableKeyPattern =
  /^(?:[1-9]\d{0,5}|[a-z][a-z0-9_]{0,63})$(?![\s\S])/u;
const recordIdPattern = /^[a-zA-Z0-9_-]{1,128}$(?![\s\S])/u;
const metafieldKeyPattern = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$(?![\s\S])/iu;
const sources = [
  'CUSTOMER_NAME',
  'PRODUCT_NAME',
  'ORDER_CODE',
  'ORDER_TOTAL',
  'CART_QUANTITY',
  'PAYMENT_AMOUNT',
  'SHIPMENT_TRACKING_CODE',
  'DISCOUNT_CODE',
  'STORE_NAME',
  'PRODUCT_METAFIELD',
] as const;

export class DraftVariableBindingDto {
  @ApiProperty()
  @Matches(variableKeyPattern)
  variable!: string;

  @ApiProperty({ enum: sources })
  @IsIn(sources)
  source!: (typeof sources)[number];

  @ApiPropertyOptional({ maxLength: 64 })
  @ValidateIf(
    (binding: DraftVariableBindingDto, value: unknown) =>
      binding.source === 'PRODUCT_METAFIELD' || value !== undefined,
  )
  @Matches(metafieldKeyPattern)
  @MaxLength(64)
  key?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @ValidateIf((_binding, value: unknown) => value !== undefined)
  @Matches(/^(?=.*\S)[^\0\r\n]+$(?![\s\S])/u)
  @MaxLength(64)
  namespace?: string;
}

export class TemplateResolutionContextDto {
  @ApiProperty({ minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  revision!: number;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  conversationId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  manualCustomerId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  productId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  orderId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  cartId?: string;

  @ApiPropertyOptional()
  @ValidateIf((_context, value: unknown) => value !== undefined)
  @Matches(recordIdPattern)
  paymentId?: string;
}

const statuses = ['RESOLVED', 'UNBOUND', 'SOURCE_UNAVAILABLE'] as const;
export class TemplateVariableCheck {
  @ApiProperty()
  variable!: string;

  @ApiProperty({ enum: statuses })
  status!: (typeof statuses)[number];
}

export class TemplateResolutionResult {
  @ApiProperty()
  revision!: number;

  @ApiProperty()
  ready!: boolean;

  @ApiProperty({ type: [TemplateVariableCheck] })
  variables!: TemplateVariableCheck[];
}

export function normalizeBindings(bindings: DraftVariableBindingDto[]) {
  if (
    new Set(bindings.map((binding) => binding.variable)).size !==
    bindings.length
  ) {
    throw new BadRequestException('Usa un solo vínculo por variable.');
  }
  return bindings.map(({ variable, source, key, namespace }) => {
    if (
      source !== 'PRODUCT_METAFIELD' &&
      (key !== undefined || namespace !== undefined)
    ) {
      throw new BadRequestException(
        'La clave y el espacio de nombres requieren un metacampo.',
      );
    }
    return {
      variable,
      source,
      ...(key && { key }),
      ...(namespace && { namespace: namespace.trim() }),
    };
  });
}

export function readBindings(value: Prisma.JsonValue) {
  const bindings = new Map<string, DraftVariableBindingDto>();
  if (!Array.isArray(value)) return bindings;
  for (const row of value) {
    if (
      row &&
      typeof row === 'object' &&
      !Array.isArray(row) &&
      typeof row.variable === 'string' &&
      variableKeyPattern.test(row.variable) &&
      typeof row.source === 'string' &&
      sources.some((source) => source === row.source)
    ) {
      bindings.set(row.variable, {
        variable: row.variable,
        source: row.source as DraftVariableBindingDto['source'],
        key: typeof row.key === 'string' ? row.key : undefined,
        namespace:
          typeof row.namespace === 'string' ? row.namespace : undefined,
      });
    }
  }
  return bindings;
}
