import {
  Body,
  BadRequestException,
  Controller,
  Get,
  MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ChannelType } from '@prisma/client';
import { Observable } from 'rxjs';
import { CurrentUser } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import { ConversationsService } from './conversations.service';
import { LeadScoringService } from '../agent-runtime/lead-scoring.service';
import { OPPORTUNITY_STATUSES, type OpportunityStatus } from '../agent-runtime/lead-scoring';
import { SALES_STAGES, type SalesStage } from '../agent-runtime/sales-state';
import { assertManager } from '../common/roles';
import { ConfigureLeadScoringDto, CorrectLeadScoreDto } from './dto/lead-scoring.dto';
import { InboxEventsService } from './inbox-events.service';
import {
  SendMessageDto,
  SendTemplateDto,
  UpdateConversationDto,
  ListTemplatesDto,
} from './dto/conversations.dto';

@ApiTags('conversations')
@ApiBearerAuth()
@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly conversationsService: ConversationsService,
    private readonly inboxEvents: InboxEventsService,
    private readonly leadScoring: LeadScoringService,
  ) {}

  @Get('scoring/policy')
  @ApiOperation({ summary: 'Get scoring rules for this business' })
  getScoringPolicy(@CurrentUser() user: AuthUserPayload) {
    return this.leadScoring.getPolicy(user.tenantId);
  }

  @Patch('scoring/policy')
  @ApiOperation({ summary: 'Update scoring rules and replay opportunities' })
  configureScoring(@CurrentUser() user: AuthUserPayload, @Body() dto: ConfigureLeadScoringDto) {
    assertManager(user, 'Solo el administrador puede cambiar las reglas de puntuación.');
    return this.leadScoring.configure(user.tenantId, {
      PRODUCT_INTEREST: dto.productInterest, PRODUCT_SELECTED: dto.productSelected,
      CHECKOUT: dto.checkout, PURCHASE_REQUEST: dto.purchaseRequest, ORDER_CREATED: dto.orderCreated,
    }, dto.windowDays);
  }

  @Get(':conversationId/scoring')
  @ApiOperation({ summary: 'Get opportunity score and its explanation' })
  getScoring(@CurrentUser() user: AuthUserPayload, @Param('conversationId') conversationId: string) {
    return this.leadScoring.get(user.tenantId, conversationId);
  }

  @Get(':conversationId/customer-profile')
  @ApiOperation({ summary: 'Consultar la actividad comercial del cliente en la conversación' })
  getCustomerProfile(@CurrentUser() user: AuthUserPayload, @Param('conversationId') conversationId: string) {
    return this.conversationsService.getCustomerProfile(user.tenantId, conversationId);
  }

  @Post(':conversationId/scoring/corrections')
  @ApiOperation({ summary: 'Apply an auditable manual score correction' })
  correctScoring(@CurrentUser() user: AuthUserPayload, @Param('conversationId') conversationId: string, @Body() dto: CorrectLeadScoreDto) {
    assertManager(user, 'Solo el administrador puede corregir la puntuación.');
    return this.leadScoring.correct(user.tenantId, conversationId, user.userId, dto.points, dto.reason, dto.correctionId);
  }

  @Sse('stream')
  @ApiOperation({
    summary: 'Inbox change stream (Server-Sent Events): `inbox` events carry conversation ids only',
  })
  stream(@CurrentUser() user: AuthUserPayload): Observable<MessageEvent> {
    return this.inboxEvents.stream(user.tenantId);
  }

  @Get('templates')
  listTemplates(@CurrentUser() user: AuthUserPayload, @Query() query: ListTemplatesDto) {
    return this.conversationsService.listTemplates(user.tenantId, query.conversationId);
  }

  @Get()
  @ApiOperation({ summary: 'List conversations with optional sales stage, opportunity status, channel and search filters' })
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query('channelType') channelType?: ChannelType,
    @Query('unattended') unattended?: string,
    @Query('salesOnly') salesOnly?: string,
    @Query('q') q?: string,
    @Query('stage') stage?: SalesStage,
    @Query('opportunityStatus') opportunityStatus?: OpportunityStatus,
  ) {
    if (stage !== undefined && !SALES_STAGES.includes(stage)) {
      throw new BadRequestException('La etapa de la oportunidad no es válida.');
    }
    if (opportunityStatus !== undefined && !OPPORTUNITY_STATUSES.includes(opportunityStatus)) {
      throw new BadRequestException('El estado de la oportunidad no es válido.');
    }
    return this.conversationsService.list(user.tenantId, {
      channelType,
      unattended: unattended === 'true',
      salesOnly: salesOnly === 'true',
      q,
      stage,
      opportunityStatus,
    });
  }

  @Get(':conversationId')
  getById(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
  ) {
    return this.conversationsService.getById(user.tenantId, conversationId);
  }

  @Patch(':conversationId')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.conversationsService.updateFlags(
      user.tenantId,
      conversationId,
      dto,
    );
  }

  @Post(':conversationId/messages')
  sendMessage(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.conversationsService.sendOperatorMessage(
      user.tenantId,
      conversationId,
      dto.text,
    );
  }

  @Post(':conversationId/templates')
  sendTemplate(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendTemplateDto,
  ) {
    return this.conversationsService.sendOperatorTemplate(
      user.tenantId,
      conversationId,
      dto.templateId,
      dto.variables ?? [],
    );
  }
}
