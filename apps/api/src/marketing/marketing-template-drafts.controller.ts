import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { MarketingTemplateCategory } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { MarketingTemplateDraftsService } from './marketing-template-drafts.service';
import { TemplateValidationResult } from './marketing-template-validation';
import {
  TemplateReviewRequest,
  TemplateReviewResult,
} from './marketing-template-review';
import {
  DraftVariableBindingDto,
  TemplateResolutionContextDto,
  TemplateResolutionResult,
  variableKeyPattern,
} from './marketing-variable-bindings';

class DraftButtonDto {
  @ApiProperty({ enum: ['QUICK_REPLY', 'URL', 'URL_DYNAMIC', 'PHONE_NUMBER'] })
  @IsIn(['QUICK_REPLY', 'URL', 'URL_DYNAMIC', 'PHONE_NUMBER'])
  type!: 'QUICK_REPLY' | 'URL' | 'URL_DYNAMIC' | 'PHONE_NUMBER';

  @ApiProperty({ maxLength: 25 })
  @Matches(/^(?=.*\S)[^\0\r\n]+$/u)
  @MaxLength(25)
  text!: string;

  @ApiProperty({ required: false, maxLength: 2000 })
  @ValidateIf(
    (button: DraftButtonDto) =>
      button.destination !== undefined || button.type !== 'QUICK_REPLY',
  )
  @IsString()
  @MaxLength(2000)
  destination?: string;

  @ApiProperty({
    required: false,
    maxLength: 128,
    description: 'Required for URL_DYNAMIC only.',
  })
  @ValidateIf(
    (button: DraftButtonDto) =>
      button.exampleSuffix !== undefined || button.type === 'URL_DYNAMIC',
  )
  @Matches(/^[a-zA-Z0-9_-]{1,128}$(?![\s\S])/u)
  exampleSuffix?: string;
}

class DraftVariableExampleDto {
  @ApiProperty()
  @Matches(variableKeyPattern)
  variable!: string;

  @ApiProperty({ maxLength: 128 })
  @Matches(/^(?=.*\S)[^\0\r\n]+$/u)
  @MaxLength(128)
  value!: string;
}

class TemplateDraftDto {
  @ApiProperty({ maxLength: 512 })
  @Matches(/^[a-z0-9_]{1,512}$/)
  name!: string;

  @ApiProperty({ example: 'es_PE' })
  @Matches(/^[a-z]{2,3}(?:_[A-Z]{2})?$/)
  language!: string;

  @ApiProperty({ enum: MarketingTemplateCategory })
  @IsEnum(MarketingTemplateCategory)
  requestedCategory!: MarketingTemplateCategory;

  @ApiProperty({ maxLength: 1024 })
  @IsString()
  @Matches(/^[^\0]*$/u)
  @MaxLength(1024)
  body!: string;

  @ApiProperty({ required: false, nullable: true, maxLength: 60 })
  @IsOptional()
  @IsString()
  @Matches(/^[^\0\r\n]*(?![\s\S])/u)
  @MaxLength(60)
  header?: string | null;

  @ApiProperty({ required: false, nullable: true, maxLength: 25 })
  @IsOptional()
  @IsString()
  @MaxLength(25)
  otpButtonText?: string | null;

  @ApiProperty({ required: false, nullable: true, minimum: 1, maximum: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  otpExpirationMinutes?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    enum: ['IMAGE', 'VIDEO', 'DOCUMENT'],
  })
  @IsOptional()
  @IsIn(['IMAGE', 'VIDEO', 'DOCUMENT'])
  mediaHeader?: 'IMAGE' | 'VIDEO' | 'DOCUMENT' | null;

  @ApiProperty({ required: false, nullable: true, maxLength: 60 })
  @IsOptional()
  @IsString()
  @Matches(/^[^\0\r\n]*(?![\s\S])/u)
  @MaxLength(60)
  footer?: string | null;

  @ApiProperty({ required: false, type: [DraftButtonDto], maxItems: 3 })
  @ValidateIf((_draft, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(3)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DraftButtonDto)
  buttons?: DraftButtonDto[];

  @ApiProperty({
    required: false,
    type: [DraftVariableExampleDto],
    maxItems: 50,
  })
  @ValidateIf((_draft, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DraftVariableExampleDto)
  variableExamples?: DraftVariableExampleDto[];

  @ApiProperty({
    required: false,
    type: [DraftVariableBindingDto],
    maxItems: 50,
  })
  @ValidateIf((_draft, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => DraftVariableBindingDto)
  variableBindings?: DraftVariableBindingDto[];
}

class UpdateTemplateDraftDto extends TemplateDraftDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  revision!: number;
}

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/whatsapp/template-drafts')
export class MarketingTemplateDraftsController {
  constructor(private readonly drafts: MarketingTemplateDraftsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthUserPayload) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar los borradores.',
    );
    return this.drafts.list(user.tenantId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() draft: TemplateDraftDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede crear borradores.',
    );
    return this.drafts.save(user.tenantId, draft);
  }

  @Get(':id/validation')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TemplateValidationResult })
  validate(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede validar borradores.',
    );
    return this.drafts.validate(user.tenantId, id);
  }

  @Post(':id/resolution')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TemplateResolutionResult })
  checkResolution(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() context: TemplateResolutionContextDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede comprobar las variables.',
    );
    return this.drafts.checkResolution(user.tenantId, id, context);
  }

  @Post(':id/review-simulation')
  @RateLimit('marketing-whatsapp-template-review-simulation', 10)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Submit a saved template revision to a review simulator',
  })
  @ApiOkResponse({ type: TemplateReviewResult })
  simulateReview(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() request: TemplateReviewRequest,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede simular la revisión.',
    );
    return this.drafts.simulateReview(user.tenantId, id, request);
  }

  @Get(':id/review-submissions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List saved review submissions for a template draft',
  })
  listReviewSubmissions(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar las revisiones.',
    );
    return this.drafts.listReviewSubmissions(user.tenantId, id);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() { revision, ...draft }: UpdateTemplateDraftDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede editar borradores.',
    );
    return this.drafts.save(user.tenantId, draft, { id, revision });
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Query('revision', ParseIntPipe) revision: number,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede eliminar borradores.',
    );
    return this.drafts.remove(user.tenantId, id, revision);
  }
}
