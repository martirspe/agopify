import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { MarketingAutomationEventType } from '@prisma/client';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  ValidateNested,
  IsEnum,
  IsISO8601,
  IsInt,
  Min,
  Max,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { Type } from 'class-transformer';
import {
  conditionModes,
  fields,
  operators,
  type ConditionRule,
} from './marketing-automation-conditions';
import {
  actionTypes,
  type AutomationAction,
} from './marketing-automation-actions';
import { MarketingAutomationService } from './marketing-automation.service';

const managerMessage =
  'Solo los administradores pueden simular automatizaciones.';
const noStore = 'no-store';

class AutomationEventKindDto {
  @ApiProperty({ enum: MarketingAutomationEventType })
  @IsEnum(MarketingAutomationEventType)
  type!: MarketingAutomationEventType;

  @ApiPropertyOptional({ example: 'demo.restock', maxLength: 64 })
  @ValidateIf((dto: AutomationEventKindDto) => dto.customName !== undefined)
  @IsString()
  @Matches(/^[a-z][a-z0-9._-]{0,63}$/u)
  customName?: string;
}

class ConditionRuleDto implements ConditionRule {
  @ApiProperty({ enum: fields })
  @IsIn(fields)
  field!: string;

  @ApiProperty({ enum: operators })
  @IsIn(operators)
  operator!: ConditionRule['operator'];

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'boolean' }],
  })
  @Allow()
  value!: ConditionRule['value'];
}

class ConditionsDto {
  @ApiProperty({ enum: conditionModes })
  @IsIn(conditionModes)
  mode!: (typeof conditionModes)[number];

  @ApiProperty({ type: [ConditionRuleDto], minItems: 1, maxItems: 20 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ConditionRuleDto)
  rules!: ConditionRuleDto[];
}

class AutomationActionDto implements AutomationAction {
  @ApiProperty({ enum: actionTypes })
  @IsIn(actionTypes)
  type!: AutomationAction['type'];

  @ApiPropertyOptional({ example: 'synthetic:welcome-template', maxLength: 74 })
  @ValidateIf((dto: AutomationActionDto) => dto.targetKey !== undefined)
  @IsString()
  @MaxLength(74)
  targetKey?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 1440 })
  @ValidateIf((dto: AutomationActionDto) => dto.minutes !== undefined)
  @IsInt()
  @Min(1)
  @Max(1440)
  minutes?: number;

  @ApiPropertyOptional({ type: ConditionsDto })
  @ValidateIf((dto: AutomationActionDto) => dto.conditions !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ConditionsDto)
  conditions?: ConditionsDto;

  @ApiPropertyOptional({ oneOf: [{ type: 'string' }, { type: 'boolean' }] })
  @Allow()
  value?: string | boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 20 })
  @ValidateIf((dto: AutomationActionDto) => dto.next !== undefined)
  @IsInt()
  @Min(0)
  @Max(20)
  next?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 20 })
  @ValidateIf((dto: AutomationActionDto) => dto.onTrue !== undefined)
  @IsInt()
  @Min(0)
  @Max(20)
  onTrue?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 20 })
  @ValidateIf((dto: AutomationActionDto) => dto.onFalse !== undefined)
  @IsInt()
  @Min(0)
  @Max(20)
  onFalse?: number;

  @ApiPropertyOptional({ maxLength: 100 })
  @ValidateIf((dto: AutomationActionDto) => dto.goalName !== undefined)
  @IsString()
  @MaxLength(100)
  goalName?: string;
}

class AutomationTriggerDto extends AutomationEventKindDto {
  @ApiPropertyOptional({ type: [AutomationActionDto], maxItems: 20 })
  @ValidateIf((dto: AutomationTriggerDto) => dto.actions !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AutomationActionDto)
  actions?: AutomationActionDto[];

  @ApiPropertyOptional({ type: ConditionsDto })
  @ValidateIf((dto: AutomationTriggerDto) => dto.conditions !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ConditionsDto)
  conditions?: ConditionsDto;

  @ApiProperty({ example: 'Pedido pagado', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  name!: string;
}

class CreateAutomationTriggerDto extends AutomationTriggerDto {
  @ApiPropertyOptional({ default: true })
  @ValidateIf((dto: CreateAutomationTriggerDto) => dto.publish !== undefined)
  @IsBoolean()
  publish?: boolean;
}

class PublishAutomationTriggerDto {
  @ApiProperty({ minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  draftRevision!: number;
}

class UpdateAutomationTriggerDto extends AutomationTriggerDto {
  @ApiProperty({ minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  draftRevision!: number;
}

class ScheduledAutomationEventDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  eventId!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Instante de ejecución en UTC',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u)
  occurredAt!: string;
}

class SyntheticAutomationEventDto extends AutomationEventKindDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: {
      oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'boolean' }],
    },
    example: { orderStatus: 'PAID', hasConsent: true, frequencyCount: 1 },
  })
  @ValidateIf((dto: SyntheticAutomationEventDto) => dto.facts !== undefined)
  @IsObject()
  facts?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: [1], default: 1 })
  @ValidateIf(
    (dto: SyntheticAutomationEventDto) => dto.schemaVersion !== undefined,
  )
  @Equals(1)
  schemaVersion?: 1;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  eventId!: string;

  @ApiProperty({ example: 'synthetic:order-001' })
  @IsString()
  @Matches(/^synthetic:[a-z][a-z0-9_-]{0,63}$/u)
  subjectKey!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-26T12:00:00Z' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u)
  occurredAt!: string;
}

class AutomationExecutionControlDto {
  @ApiProperty({ enum: ['resume', 'cancel'] })
  @IsIn(['resume', 'cancel'])
  action!: 'resume' | 'cancel';
}

class AutomationTriggerQuery {
  @ApiPropertyOptional()
  @ValidateIf((dto: AutomationTriggerQuery) => dto.after !== undefined)
  @IsString()
  @Matches(/^[a-z0-9]{1,64}$/u)
  after?: string;
}

@ApiTags('Marketing')
@ApiBearerAuth()
@Controller('marketing/automations')
export class MarketingAutomationController {
  constructor(private readonly automations: MarketingAutomationService) {}

  @Get('recipes')
  @ApiOperation({
    summary: 'Listar automatizaciones preconfiguradas para simulación',
  })
  @Header('Cache-Control', noStore)
  listRecipes(@CurrentUser() user: AuthUserPayload) {
    assertManager(user, managerMessage);
    return this.automations.listRecipes(user.tenantId);
  }

  @Post('recipes/:key/draft')
  @ApiOperation({
    summary: 'Crear un borrador sin publicar desde la biblioteca',
  })
  @Header('Cache-Control', noStore)
  createRecipeDraft(
    @CurrentUser() user: AuthUserPayload,
    @Param('key') key: string,
  ) {
    assertManager(user, managerMessage);
    return this.automations.createRecipeDraft(user.tenantId, key);
  }

  @Get('triggers')
  @Header('Cache-Control', noStore)
  listTriggers(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: AutomationTriggerQuery,
  ) {
    assertManager(user, managerMessage);
    return this.automations.listTriggers(user.tenantId, query.after);
  }

  @Post('triggers')
  @Header('Cache-Control', noStore)
  createTrigger(
    @CurrentUser() user: AuthUserPayload,
    @Body() input: CreateAutomationTriggerDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.createTrigger(user.tenantId, input);
  }

  @Put('triggers/:id/draft')
  @Header('Cache-Control', noStore)
  updateTrigger(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() input: UpdateAutomationTriggerDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.updateTrigger(user.tenantId, id, input);
  }

  @Post('triggers/:id/publish')
  @HttpCode(200)
  @Header('Cache-Control', noStore)
  publishTrigger(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() input: PublishAutomationTriggerDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.publishTrigger(
      user.tenantId,
      id,
      input.draftRevision,
    );
  }

  @Get('triggers/:id/versions/:version/simulation-metrics')
  @Header('Cache-Control', noStore)
  simulationMetrics(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    assertManager(user, managerMessage);
    return this.automations.simulationMetrics(user.tenantId, id, version);
  }

  @Get('triggers/:id/versions/:version')
  @Header('Cache-Control', noStore)
  readVersion(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Param('version', ParseIntPipe) version: number,
  ) {
    assertManager(user, managerMessage);
    return this.automations.readVersion(user.tenantId, id, version);
  }

  @Post('scheduled-events')
  @HttpCode(200)
  @Header('Cache-Control', noStore)
  @ApiOperation({
    summary: 'Programar una fecha para el simulador de automatizaciones',
  })
  scheduleEvent(
    @CurrentUser() user: AuthUserPayload,
    @Body() input: ScheduledAutomationEventDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.scheduleEvent(
      user.tenantId,
      input.eventId,
      new Date(input.occurredAt),
    );
  }

  @Post('simulated-events')
  @HttpCode(200)
  @Header('Cache-Control', noStore)
  simulateEvent(
    @CurrentUser() user: AuthUserPayload,
    @Body() input: SyntheticAutomationEventDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.simulateEvent(user.tenantId, input);
  }

  @Post('simulated-events/:eventId/control')
  @HttpCode(200)
  @Header('Cache-Control', noStore)
  controlEvent(
    @CurrentUser() user: AuthUserPayload,
    @Param('eventId', new ParseUUIDPipe({ version: '4' })) eventId: string,
    @Body() input: AutomationExecutionControlDto,
  ) {
    assertManager(user, managerMessage);
    return this.automations.controlEvent(user.tenantId, eventId, input.action);
  }

  @Get('simulated-events/:eventId')
  @Header('Cache-Control', noStore)
  readEvent(
    @CurrentUser() user: AuthUserPayload,
    @Param('eventId', new ParseUUIDPipe({ version: '4' })) eventId: string,
  ) {
    assertManager(user, managerMessage);
    return this.automations.readEvent(user.tenantId, eventId);
  }
}
