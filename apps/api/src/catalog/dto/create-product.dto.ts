import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO31661Alpha2,
  IsOptional,
  IsObject,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VariantOptionDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  value!: string;
}

/** Free-form product/variant metafield (not category attributeValues). */
export class ProductMetafieldDto {
  @ApiProperty({ example: 'care_guide' })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/i)
  key!: string;

  @ApiPropertyOptional({ example: 'custom' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  namespace?: string;

  @ApiProperty({ example: 'Lavar a mano' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  value!: string;
}

export class ProductVariantInputDto {
  @ApiPropertyOptional({ description: 'Stock count when editing began; detects concurrent reservations' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  expectedStockQty?: number | null;
  @ApiPropertyOptional({ type: [VariantOptionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => VariantOptionDto)
  options?: VariantOptionDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  priceInherited?: boolean;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({ example: 'SKU-NEGRO-M' })
  @IsOptional()
  @IsString()
  sku?: string;

  @ApiPropertyOptional({ example: 'Color' })
  @IsOptional()
  @IsString()
  option1Name?: string;

  @ApiPropertyOptional({ example: 'Negro' })
  @IsOptional()
  @IsString()
  option1Value?: string;

  @ApiPropertyOptional({ example: 'Talla' })
  @IsOptional()
  @IsString()
  option2Name?: string;

  @ApiPropertyOptional({ example: 'M' })
  @IsOptional()
  @IsString()
  option2Value?: string;

  @ApiPropertyOptional({ example: 'Material' })
  @IsOptional()
  @IsString()
  option3Name?: string;

  @ApiPropertyOptional({ example: 'Algodón' })
  @IsOptional()
  @IsString()
  option3Value?: string;

  @ApiPropertyOptional({ description: 'Photo of this variant (from POST /catalog/media)' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(500)
  imageUrl?: string | null;

  @ApiProperty({ example: 8900 })
  @IsInt()
  @Min(0)
  priceCents!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  stockQty?: number | null;

  @ApiPropertyOptional({ type: [ProductMetafieldDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductMetafieldDto)
  metafields?: ProductMetafieldDto[] | null;
}

export class ScentNoteDto {
  @ApiProperty({ example: 'Salida' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: 'Bergamota y pimienta rosa' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class ProductAttributeDto {
  @ApiProperty({ example: 'Material' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @ApiProperty({ example: 'Algodón pima' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  value!: string;
}

export class ProductFaqDto {
  @ApiProperty({ example: '¿Destiñe al lavarlo?' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  question!: string;

  @ApiProperty({ example: 'No, el color es fijo si se lava en frío.' })
  @IsString()
  @MinLength(1)
  @MaxLength(600)
  answer!: string;
}

/** Rich product content: shown on the store page and read by the sales agent. */
export class ProductDetailsDto {
  @ApiPropertyOptional({ type: [String], description: 'Needs and occasions supported by the product' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  useCases?: string[];

  @ApiPropertyOptional({ type: [String], description: 'What is excluded or unsuitable' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  exclusions?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Compatible equipment, software or conditions' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  compatibility?: string[];

  @ApiPropertyOptional({ description: 'Product-specific return and change conditions' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  returns?: string;

  @ApiPropertyOptional({ description: 'Digital file format or access platform' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  digitalFormat?: string;

  @ApiPropertyOptional({ description: 'Digital usage rights' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  license?: string;

  @ApiPropertyOptional({ description: 'Digital access duration and included updates' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accessDuration?: string;

  @ApiPropertyOptional({ example: '50 ml' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  size?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  benefits?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  usage?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  notes?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'What the piece contains (shown in sets)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  highlights?: string[];

  @ApiPropertyOptional({ example: 'Floral' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  family?: string;

  @ApiPropertyOptional({ example: 'Intensa' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  intensity?: string;

  @ApiPropertyOptional({ type: [ScentNoteDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => ScentNoteDto)
  scent?: ScentNoteDto[];

  @ApiPropertyOptional({
    description: 'Show the gallery photos together as one composition',
  })
  @IsOptional()
  @IsBoolean()
  montage?: boolean;

  @ApiPropertyOptional({ type: [ProductAttributeDto], description: 'Specifications as name/value pairs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductAttributeDto)
  attributes?: ProductAttributeDto[];

  @ApiPropertyOptional({ example: 'Piel seca o sensible', description: 'Who it is for' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  audience?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Words buyers use to look for it (search only, not shown)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  keywords?: string[];

  @ApiPropertyOptional({ type: [String], description: 'What comes in the box or the service' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  contents?: string[];

  @ApiPropertyOptional({ example: '6 meses por defectos de fábrica' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  warranty?: string;

  @ApiPropertyOptional({ type: [ProductFaqDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ProductFaqDto)
  faqs?: ProductFaqDto[];

  @ApiPropertyOptional({ type: [String], description: 'Services: what the buyer must do or bring' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  requirements?: string[];

  @ApiPropertyOptional({ example: 'Lima Moderna', description: 'Services: area covered' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  coverage?: string;

  @ApiPropertyOptional({ description: 'Services: rescheduling and cancellation policy' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  cancellation?: string;
}

export class ProductMediaInputDto {
  @ApiProperty()
  @IsUrl({
    protocols: ['https', 'http'],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(500)
  url!: string;

  @ApiPropertyOptional({ enum: ['image', 'related'] })
  @IsOptional()
  @IsIn(['image', 'related'])
  kind?: 'image' | 'related';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  alt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  caption?: string;
}

/** Piece of a set: the set takes `quantity` units of this product per unit sold. */
export class ProductComponentInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(40)
  productId!: string;

  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export const PRODUCT_KINDS = ['PRODUCT', 'SERVICE', 'DIGITAL'] as const;
export const SERVICE_MODES = ['onsite', 'home', 'online'] as const;
export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export const PRODUCT_CHANNELS = ['STORE', 'WHATSAPP', 'INSTAGRAM'] as const;
export type ServiceMode = (typeof SERVICE_MODES)[number];

export class ChannelListingDto {
  @ApiProperty({ enum: PRODUCT_CHANNELS })
  @IsIn(PRODUCT_CHANNELS)
  channel!: (typeof PRODUCT_CHANNELS)[number];

  @ApiProperty()
  @IsBoolean()
  isPublished!: boolean;
}

export class OptionValueDto {
  @ApiProperty({ example: 'Negro' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  value!: string;

  @ApiPropertyOptional({ example: '#111111', description: 'Hex swatch for color axes (#rrggbb)' })
  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;
}

export class OptionDefinitionDto {
  @ApiProperty({ example: 'Color' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @ApiProperty({
    type: [OptionValueDto],
    example: [{ value: 'Negro', color: '#111111' }, { value: 'Blanco', color: '#ffffff' }],
    description: 'Legacy string entries are also accepted and normalized to { value }.',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OptionValueDto)
  @Transform(({ value }) => {
    if (!Array.isArray(value)) return value;
    return value.map((entry: unknown) =>
      typeof entry === 'string' ? { value: entry } : entry,
    );
  })
  values!: OptionValueDto[];
}

/** Fields shared by create and update for templates, sets, inventory and services. */
export class ProductExtrasDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  shippingPackageId?: string | null;

  @ApiPropertyOptional({ description: 'ISO 3166-1 alpha-2 country code' })
  @IsOptional()
  @IsISO31661Alpha2()
  @Matches(/^[A-Z]{2}$/)
  countryOfOrigin?: string | null;

  @ApiPropertyOptional({ description: 'Classification category; null keeps only merchant collection labels' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  categoryId?: string | null;

  @ApiPropertyOptional({
    description: 'Category metafield values by attribute key (string or list of entries, Shopify-style)',
  })
  @IsOptional()
  @IsObject()
  attributeValues?: Record<string, string | string[]> | null;
  @ApiPropertyOptional({
    enum: PRODUCT_KINDS,
    description:
      'SERVICE and DIGITAL have no stock and are never shipped; DIGITAL is delivered by access link once paid',
  })
  @IsOptional()
  @IsIn(PRODUCT_KINDS)
  kind?: (typeof PRODUCT_KINDS)[number];

  @ApiPropertyOptional({
    example: 60,
    description: 'Services only: approximate length in minutes',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(5)
  @Max(1440)
  durationMinutes?: number | null;

  @ApiPropertyOptional({
    enum: SERVICE_MODES,
    description: 'Services only: where it is delivered',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(SERVICE_MODES)
  serviceMode?: ServiceMode | null;

  @ApiPropertyOptional({
    example: 'https://drive.google.com/drive/folders/abc',
    description:
      'Digital only: access link shown to the buyer once the order is paid; never public',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  digitalAccessUrl?: string | null;

  @ApiPropertyOptional({
    example: 'Descarga el PDF desde la carpeta compartida.',
    description: 'Digital only: how to use the access',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(600)
  digitalInstructions?: string | null;

  @ApiPropertyOptional({ example: 'PER-50' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(60)
  sku?: string | null;

  @ApiPropertyOptional({ example: 'Ccori' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  line?: string | null;

  @ApiPropertyOptional({ type: ProductDetailsDto, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @ValidateNested()
  @Type(() => ProductDetailsDto)
  details?: ProductDetailsDto | null;

  @ApiPropertyOptional({
    type: [ProductMediaInputDto],
    description: 'Replaces mediaUrls when sent',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => ProductMediaInputDto)
  media?: ProductMediaInputDto[];

  @ApiPropertyOptional({
    type: [ProductComponentInputDto],
    description: 'Pieces when sold as a set',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductComponentInputDto)
  components?: ProductComponentInputDto[];
}

export class CreateProductDto extends ProductExtrasDto {
  @ApiProperty({ example: 'polo-basico' })
  @IsString()
  @MinLength(2)
  handle!: string;

  @ApiProperty({ example: 'Polo básico' })
  @IsString()
  @MinLength(2)
  @MaxLength(250)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  descriptionShort?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionFull?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Legacy free labels; prefer collectionIds. Synced from collections when memberships are set.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Merchant collection IDs for this product' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @IsString({ each: true })
  collectionIds?: string[];

  @ApiProperty({ example: 8900, description: 'Price in cents' })
  @IsInt()
  @Min(0)
  basePriceCents!: number;

  @ApiPropertyOptional({ example: 'PEN' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES, default: 'DRAFT' })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES)
  status?: (typeof PRODUCT_STATUSES)[number];

  @ApiPropertyOptional({
    type: [ChannelListingDto],
    description: 'Per-channel visibility; only ACTIVE products may publish',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ChannelListingDto)
  channelListings?: ChannelListingDto[];

  @ApiPropertyOptional({ type: [OptionDefinitionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => OptionDefinitionDto)
  optionDefinitions?: OptionDefinitionDto[];

  /** @deprecated Prefer status=DRAFT|ACTIVE. Mapped for one release. */
  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  stockUnlimited?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  stockQty?: number;

  @ApiPropertyOptional({ type: [ProductVariantInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ProductVariantInputDto)
  variants?: ProductVariantInputDto[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Public media URLs (from POST /catalog/media)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mediaUrls?: string[];

  /** @deprecated Prefer channelListings STORE. Mapped for one release. */
  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsBoolean()
  isPublishedOnStore?: boolean;

  @ApiPropertyOptional({
    example: 12900,
    description: 'Struck-through price in cents',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  compareAtPriceCents?: number | null;

  @ApiPropertyOptional({ example: 'Andes Cotton' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(60)
  brand?: string | null;

  @ApiPropertyOptional({
    example: 0,
    description: 'Lower numbers appear first in the store',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(70)
  seoTitle?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(160)
  seoDescription?: string | null;

  @ApiPropertyOptional({ example: 4500, description: 'Merchant cost in cents' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  costCents?: number | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  taxable?: boolean;

  @ApiPropertyOptional({ example: 'Mi tienda' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  vendor?: string | null;

  @ApiPropertyOptional({ type: [String], example: ['verano', 'cuero'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Shipping mass in grams (PRODUCT only)' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(2_000_000)
  weightGrams?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(100_000)
  lengthMm?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(100_000)
  widthMm?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(100_000)
  heightMm?: number | null;

  @ApiPropertyOptional({ type: [ProductMetafieldDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ProductMetafieldDto)
  metafields?: ProductMetafieldDto[] | null;
}
