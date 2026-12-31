import {
  Body,
  Controller,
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
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import {
  MarketingCampaignObjective,
  MarketingCampaignRecurrence,
  MarketingExperimentMetric,
  MarketingTemplateMediaFormat,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingCampaignService } from './marketing-campaign.service';

class CampaignVariableDto {
  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(80)
  @Matches(
    /^(?:(?:HEADER|BODY):(?:[1-9]\d{0,5}|[a-z][a-z0-9_]{0,63})|BUTTON:\d{1,3}:1)$/u,
  )
  key!: string;

  @ApiProperty({ maxLength: 1024 })
  @IsString()
  @MaxLength(1024)
  value!: string;
}

class CampaignContentQuery {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  senderId!: string;

  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  templateId!: string;
}

class DailyHoursDto {
  @ApiProperty({ example: '09:00' })
  @IsString()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)
  start!: string;

  @ApiProperty({ example: '18:00' })
  @IsString()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/u)
  end!: string;
}

class CampaignScheduleDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100000, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  dailyLimit?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 1000, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  batchSize?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 1440, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  batchIntervalMinutes?: number | null;

  @ApiPropertyOptional({ type: DailyHoursDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DailyHoursDto)
  window?: DailyHoursDto | null;

  @ApiPropertyOptional({ type: DailyHoursDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DailyHoursDto)
  quietHours?: DailyHoursDto | null;

  @ApiProperty({ example: '2032-07-15T09:30' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u)
  localDateTime!: string;

  @ApiProperty({ example: 'America/Lima', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  timeZone!: string;

  @ApiPropertyOptional({ enum: MarketingCampaignRecurrence, nullable: true })
  @IsOptional()
  @IsEnum(MarketingCampaignRecurrence)
  recurrence?: MarketingCampaignRecurrence | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  remainingOccurrences?: number | null;
}

class CampaignExperimentDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  templateId!: string;

  @ApiProperty({ enum: [0, 10, 20] })
  @IsIn([0, 10, 20])
  controlPercent!: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 90, default: 7 })
  @ValidateIf((_body, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(90)
  durationDays?: number;

  @ApiPropertyOptional({
    enum: MarketingExperimentMetric,
    default: 'CONVERSIONS',
  })
  @ValidateIf((_body, value: unknown) => value !== undefined)
  @IsEnum(MarketingExperimentMetric)
  primaryMetric?: MarketingExperimentMetric;

  @ApiPropertyOptional({ enum: MarketingExperimentMetric, nullable: true })
  @IsOptional()
  @IsEnum(MarketingExperimentMetric)
  secondaryMetric?: MarketingExperimentMetric | null;
}

class CampaignDraftDto {
  @ApiPropertyOptional({ type: CampaignExperimentDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CampaignExperimentDto)
  experiment?: CampaignExperimentDto | null;

  @ApiProperty({ maxLength: 120 })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ enum: MarketingCampaignObjective, nullable: true })
  @IsOptional()
  @IsEnum(MarketingCampaignObjective)
  objective?: MarketingCampaignObjective | null;

  @ApiPropertyOptional({ maxLength: 128, nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  senderId?: string | null;

  @ApiPropertyOptional({ maxLength: 128, nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  audienceId?: string | null;

  @ApiPropertyOptional({ maxLength: 128, nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  templateId?: string | null;

  @ApiPropertyOptional({ type: [CampaignVariableDto], maxItems: 50 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CampaignVariableDto)
  templateVariables?: CampaignVariableDto[];

  @ApiPropertyOptional({ enum: MarketingTemplateMediaFormat, nullable: true })
  @IsOptional()
  @IsEnum(MarketingTemplateMediaFormat)
  headerMediaFormat?: MarketingTemplateMediaFormat | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  headerMediaUrl?: string | null;

  @ApiPropertyOptional({ type: CampaignScheduleDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CampaignScheduleDto)
  schedule?: CampaignScheduleDto | null;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 2147483647,
    nullable: true,
    description: 'Presupuesto en céntimos de PEN.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  budgetCents?: number | null;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 100,
    nullable: true,
    description: 'Máximo de simulaciones por destinatario en 24 horas.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  frequencyLimit?: number | null;
}

class UpdateCampaignDraftDto extends CampaignDraftDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  revision!: number;
}

class CampaignRevisionDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  revision!: number;
}

class CampaignControlDto extends CampaignRevisionDto {
  @ApiProperty({ enum: ['pause', 'resume', 'cancel', 'retry'] })
  @IsIn(['pause', 'resume', 'cancel', 'retry'])
  action!: 'pause' | 'resume' | 'cancel' | 'retry';
}

class CampaignPreviewDto extends CampaignRevisionDto {
  @ApiPropertyOptional({ enum: [0, 10, 20] })
  @ValidateIf((_body, value: unknown) => value !== undefined)
  @IsIn([0, 10, 20])
  experimentControlPercent?: number;
}

const managerMessage =
  'Solo el dueño o un administrador puede gestionar campañas.';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/campaigns')
export class MarketingCampaignController {
  constructor(private readonly campaigns: MarketingCampaignService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthUserPayload, @Query('page') page?: string) {
    assertManager(user, managerMessage);
    const pageNumber = /^\d{1,6}$/.test(page ?? '')
      ? Math.max(1, Number(page))
      : 1;
    return this.campaigns.list(user.tenantId, pageNumber);
  }

  @Get('content-requirements')
  @Header('Cache-Control', 'no-store')
  contentRequirements(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: CampaignContentQuery,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.contentRequirements(
      user.tenantId,
      query.senderId,
      query.templateId,
    );
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    assertManager(user, managerMessage);
    return this.campaigns.read(user.tenantId, id);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() draft: CampaignDraftDto,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.save(user.tenantId, draft);
  }

  @Post(':id/simulation-control')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  controlSimulation(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CampaignControlDto,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.controlSimulation(
      user.tenantId,
      id,
      dto.revision,
      dto.action,
    );
  }

  @Get(':id/simulation-metrics')
  @Header('Cache-Control', 'no-store')
  simulationMetrics(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.simulationMetrics(user.tenantId, id);
  }

  @Get(':id/simulated-executions')
  @Header('Cache-Control', 'no-store')
  simulatedExecutions(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.simulatedExecutions(user.tenantId, id);
  }

  @Get(':id/experiment-observations/:revision')
  @Header('Cache-Control', 'no-store')
  experimentObservations(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Param('revision', ParseIntPipe) revision: number,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.experimentObservations(user.tenantId, id, revision);
  }

  @Post(':id/simulated-executions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  executeSimulation(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CampaignRevisionDto,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.executeSimulation(user.tenantId, id, dto.revision);
  }

  @Post(':id/simulate')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  simulate(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CampaignPreviewDto,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.simulate(
      user.tenantId,
      id,
      dto.revision,
      dto.experimentControlPercent,
    );
  }

  @Put(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() draft: UpdateCampaignDraftDto,
  ) {
    assertManager(user, managerMessage);
    return this.campaigns.save(user.tenantId, draft, {
      id,
      revision: draft.revision,
    });
  }
}
