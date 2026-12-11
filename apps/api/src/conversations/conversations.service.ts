import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Channel, ChannelType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ChannelMessengerService } from '../channels/channel-messenger.service';
import { isIntegrationActive } from '../integrations/integration-state';
import { buildAgentContext, HISTORY_LIMIT } from '../agent-runtime/conversation-context';
import { SalesAgentRuntimeService } from '../agent-runtime/sales-agent-runtime.service';
import { readSalesState, SALES_STAGES, type SalesStage } from '../agent-runtime/sales-state';
import { WON_ORDER_STATUSES, type OpportunityStatus } from '../agent-runtime/lead-scoring';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { MediaService } from '../catalog/media.service';
import { MetaWhatsAppClient } from '../channels/meta-whatsapp.client';
import { asWhatsAppMetadata } from '../channels/whatsapp-metadata';
import { OrderEmailService } from '../checkout/order-email.service';
import { InboxEventsService } from './inbox-events.service';
import { SalesGatewayService } from './sales-gateway.service';
import { WHATSAPP_AUDIO_PENDING } from './whatsapp-audio';
import { isReminderConsent, isReminderOptOut, WHATSAPP_WINDOW_MS } from './payment-reminder-policy';
import { PaymentRemindersService } from './payment-reminders.service';
import {
  toMessageTemplate,
  renderTemplateBody,
} from './message-templates';

type ConversationFilters = {
  channelType?: ChannelType;
  unattended?: boolean;
  salesOnly?: boolean;
  q?: string;
  stage?: SalesStage;
  opportunityStatus?: OpportunityStatus;
};

const INBOX_LIMIT = 100;

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentRuntime: SalesAgentRuntimeService,
    private readonly metaWhatsApp: MetaWhatsAppClient,
    private readonly messenger: ChannelMessengerService,
    private readonly planLimits: PlanLimitsService,
    private readonly media: MediaService,
    private readonly inboxEvents: InboxEventsService,
    private readonly emails: OrderEmailService,
    private readonly salesGateway: SalesGatewayService,
    private readonly paymentReminders: PaymentRemindersService,
  ) {}

  async list(
    tenantId: string,
    filters: ConversationFilters = {},
  ) {
    const where: Prisma.ConversationWhereInput = {
      tenantId,
      ...(filters?.unattended ? { markedUnattended: true } : {}),
      ...(filters?.salesOnly ? { markedAsSale: true } : {}),
      ...(filters?.channelType
        ? { channel: { type: filters.channelType } }
        : {}),
      ...(filters?.q
        ? {
            OR: [
              { contactName: { contains: filters.q, mode: 'insensitive' } },
              { contactPhone: { contains: filters.q } },
            ],
          }
        : {}),
    };

    const matches = filters.stage || filters.opportunityStatus
      ? await this.findOpportunityMatches(tenantId, filters)
      : undefined;
    if (matches?.length === 0) return [];

    return this.prisma.conversation.findMany({
      where: matches ? { ...where, id: { in: matches.map(({ id }) => id) } } : where,
      include: {
        channel: {
          select: {
            id: true,
            type: true,
            healthStatus: true,
            displayName: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          omit: { appointmentTurn: true },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: INBOX_LIMIT,
    });
  }

  private findOpportunityMatches(tenantId: string, filters: ConversationFilters) {
    const search = `%${filters.q ?? ''}%`;
    // Match readSalesState's fallback and the same current order as the scoring explanation.
    return this.prisma.$queryRaw<{ id: string }[]>`
      SELECT c.id
      FROM "Conversation" c
      JOIN "SalesOpportunity" opportunity
        ON opportunity."conversationId" = c.id AND opportunity."tenantId" = c."tenantId"
      CROSS JOIN LATERAL (
        SELECT CASE
          WHEN c."salesState"->'version' = '1'::jsonb
            AND c."salesState"->>'stage' IN (${Prisma.join(SALES_STAGES)})
          THEN c."salesState"
          ELSE '{"stage":"NEW"}'::jsonb
        END AS state
      ) sales
      ${filters.opportunityStatus ? Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT o.status
          FROM "Order" o
          WHERE o."tenantId" = c."tenantId" AND o."conversationId" = c.id
            AND (NULLIF(sales.state->>'orderId', '') IS NULL OR o.id = sales.state->>'orderId')
          ORDER BY o."createdAt" DESC, o.id DESC
          LIMIT 1
        ) current_order ON true
      ` : Prisma.empty}
      WHERE c."tenantId" = ${tenantId}
        ${filters.channelType ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM "Channel" channel WHERE channel.id = c."channelId" AND channel.type = ${filters.channelType}::"ChannelType"
        )` : Prisma.empty}
        ${filters.unattended ? Prisma.sql`AND c."markedUnattended"` : Prisma.empty}
        ${filters.salesOnly ? Prisma.sql`AND c."markedAsSale"` : Prisma.empty}
        ${filters.q ? Prisma.sql`AND (c."contactName" ILIKE ${search} OR c."contactPhone" LIKE ${search})` : Prisma.empty}
        ${filters.stage ? Prisma.sql`AND sales.state->>'stage' = ${filters.stage}` : Prisma.empty}
        ${filters.opportunityStatus ? Prisma.sql`AND (CASE
          WHEN current_order.status::text IN (${Prisma.join(WON_ORDER_STATUSES)}) THEN 'WON'
          WHEN sales.state->>'stage' = 'LOST' OR current_order.status = 'CANCELLED' THEN 'LOST'
          WHEN c.status = 'CLOSED' AND current_order.status IS NULL THEN 'ABANDONED'
          ELSE 'OPEN'
        END) = ${filters.opportunityStatus}` : Prisma.empty}
      ORDER BY c."updatedAt" DESC, c.id DESC
      LIMIT ${INBOX_LIMIT}
    `;
  }

  async getCustomerProfile(tenantId: string, conversationId: string) {
    const profile = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: {
        lastInboundAt: true,
        paymentRemindersOptedOutAt: true,
        orders: {
          where: { tenantId, status: { not: 'DRAFT' } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 10,
          select: { id: true, code: true, status: true, totalCents: true, currency: true, createdAt: true },
        },
        paymentReminders: {
          where: { tenantId },
          orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
          take: 10,
          select: { id: true, scheduledAt: true, status: true },
        },
      },
    });
    if (!profile) throw new NotFoundException('Conversación no encontrada.');
    return profile;
  }

  async getById(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      include: {
        channel: true,
        messages: { orderBy: { createdAt: 'asc' }, take: 200, omit: { appointmentTurn: true } },
      },
    });
    if (!conversation) {
      throw new NotFoundException('Conversación no encontrada.');
    }

    const linkedOrder = await this.prisma.order.findFirst({
      where: { tenantId, conversationId: conversation.id },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { take: 3 },
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    return {
      ...conversation,
      messagingWindow: conversation.channel.type === 'TIKTOK_LIVE'
        ? { canSendFreeForm: false, closesAt: null, reason: 'TikTok LIVE requiere revisión y envío manual desde su panel.' }
        : this.getMessagingWindow(conversation.lastInboundAt),
      linkedOrder: linkedOrder
        ? {
            id: linkedOrder.id,
            status: linkedOrder.status,
            totalCents: linkedOrder.totalCents,
            currency: linkedOrder.currency,
            itemCount: linkedOrder.items.length,
            paymentStatus: linkedOrder.payments[0]?.status ?? null,
            checkoutUrl: linkedOrder.payments[0]?.checkoutUrl ?? null,
            updatedAt: linkedOrder.updatedAt,
          }
        : null,
    };
  }

  async updateFlags(
    tenantId: string,
    conversationId: string,
    data: {
      agentEnabled?: boolean;
      markedAsSale?: boolean;
      markedUnattended?: boolean;
      status?: 'OPEN' | 'PAUSED' | 'CLOSED';
    },
  ) {
    await this.ensureOwnership(tenantId, conversationId);
    if (data.agentEnabled) {
      const conversation = await this.prisma.conversation.findFirst({ where: { id: conversationId, tenantId }, select: { channel: { select: { type: true } } } });
      if (conversation?.channel.type === 'TIKTOK_LIVE') throw new BadRequestException('TikTok LIVE no permite activar respuestas automáticas. Usa su panel para revisar las sugerencias.');
    }
    // Pausing/resuming the sales agent is only driven by this explicit flag (Inbox
    // "Pausar IA" / "Reactivar IA"). Viewing the thread or sending a human reply must not.
    const status =
      data.status ??
      (data.agentEnabled === true
        ? 'OPEN'
        : data.agentEnabled === false
          ? 'PAUSED'
          : undefined);
    if (data.agentEnabled === false || (status && status !== 'OPEN') || data.markedAsSale === true) {
      await this.paymentReminders.recordIntervention(tenantId, conversationId);
    }
    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        agentEnabled: data.agentEnabled,
        markedAsSale: data.markedAsSale,
        markedUnattended: data.markedUnattended,
        status,
      },
    });
    this.inboxEvents.publish(tenantId, conversationId, 'conversation');
    return updated;
  }

  async sendOperatorMessage(
    tenantId: string,
    conversationId: string,
    text: string,
  ) {
    const conversation = await this.getById(tenantId, conversationId);
    if (conversation.channel.type === 'TIKTOK_LIVE') {
      throw new ForbiddenException('Las respuestas LIVE se revisan y copian desde el panel TikTok LIVE. Tu conexión no permite enviarlas automáticamente.');
    }
    const window = this.getMessagingWindow(conversation.lastInboundAt);

    if (!window.canSendFreeForm) {
      throw new ForbiddenException(
        'No puedes responder: el cliente no escribió en las últimas 24 horas. Usa una plantilla Meta aprobada.',
      );
    }

    const recipient = this.messenger.recipientOf(conversation.channel, conversation);
    await this.paymentReminders.recordIntervention(tenantId, conversationId);
    const send = recipient ? await this.messenger.sendText(conversation.channel, recipient, text) : null;
    if (send && !send.ok) {
      this.logger.warn(`Operator outbound failed: ${send.error}`);
    }
    const externalId = send?.messageId;

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        omit: { appointmentTurn: true },
        data: {
          conversationId,
          direction: 'OUTBOUND',
          authorType: 'HUMAN_OPERATOR',
          body: text,
          externalId,
        },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { markedUnattended: false },
      }),
    ]);
    this.inboxEvents.publish(tenantId, conversationId);

    return {
      message,
      agentEnabled: conversation.agentEnabled,
      notice: conversation.agentEnabled
        ? 'Mensaje enviado. La IA sigue activa; usa «Pausar IA» si quieres atender solo tú.'
        : 'Mensaje enviado. La IA sigue pausada en esta conversación.',
    };
  }

  private templateConnection(channel: Channel) {
    if (channel.type !== 'WHATSAPP') throw new BadRequestException('Las plantillas solo están disponibles para WhatsApp.');
    if (!['CONNECTED', 'DEGRADED'].includes(channel.healthStatus)) throw new BadRequestException('Conecta el canal de WhatsApp antes de enviar una plantilla.');
    const metadata = asWhatsAppMetadata(channel.metadata);
    if (!metadata?.wabaId || !/^\d+$/.test(metadata.wabaId)) throw new BadRequestException('Vuelve a conectar WhatsApp para vincular la cuenta y consultar sus plantillas.');
    return { ...metadata, wabaId: metadata.wabaId };
  }

  private async templatesForChannel(channel: Channel) {
    const result = await this.metaWhatsApp.listMessageTemplates(this.templateConnection(channel));
    if (!result.ok) throw new BadRequestException(result.error || 'No pudimos consultar las plantillas de WhatsApp.');
    return (result.templates ?? []).filter(item => item.status === 'APPROVED').map(toMessageTemplate);
  }

  async listTemplates(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId }, include: { channel: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada.');
    if (conversation.channel.type !== 'WHATSAPP') return [];
    return this.templatesForChannel(conversation.channel);
  }

  async sendOperatorTemplate(
    tenantId: string,
    conversationId: string,
    templateId: string,
    variables: string[] = [],
  ) {
    const conversation = await this.getById(tenantId, conversationId);
    const metadata = this.templateConnection(conversation.channel);
    if (!conversation.contactPhone?.replace(/\D/g, '')) throw new BadRequestException('La conversación no tiene un teléfono de WhatsApp válido.');
    // Recheck approval and ownership at send time; never trust the selector's cached assets.
    const template = (await this.templatesForChannel(conversation.channel)).find(item => item.id === templateId);
    if (!template) {
      throw new BadRequestException('La plantilla ya no está aprobada o no pertenece a esta cuenta de WhatsApp. Actualiza las plantillas.');
    }
    if (template.unsupportedReason) throw new BadRequestException(template.unsupportedReason);
    if (variables.length !== template.parameterNames.length || variables.some(value => !value.trim() || /[\r\n\t]/.test(value))) {
      throw new BadRequestException('Completa todas las variables de la plantilla con texto sin saltos de línea ni tabulaciones.');
    }
    const rendered = renderTemplateBody(template, variables);
    await this.paymentReminders.recordIntervention(tenantId, conversationId);
    const send = await this.metaWhatsApp.sendTemplateMessage({
      phoneNumberId: metadata.phoneNumberId,
      accessToken: metadata.accessToken,
      ...(metadata.appSecretEnc ? { appSecretEnc: metadata.appSecretEnc } : {}),
      toPhone: conversation.contactPhone,
      templateName: template.name,
      languageCode: template.language,
      bodyParameters: variables,
      ...(template.namedParameters ? { bodyParameterNames: template.parameterNames } : {}),
    });
    if (!send.ok) {
      this.logger.warn(`Template outbound failed: ${send.error}`);
      throw new BadRequestException(
        send.error || 'No se pudo enviar la plantilla por Meta',
      );
    }
    if (!send.messageId || send.dryRun) throw new BadRequestException('WhatsApp no confirmó la aceptación de la plantilla. Revisa el canal antes de reenviarla.');
    const externalId = send.messageId;

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        omit: { appointmentTurn: true },
        data: {
          conversationId,
          direction: 'OUTBOUND',
          authorType: 'HUMAN_OPERATOR',
          body: rendered,
          externalId,
          metadata: {
            templateId: template.id,
            templateName: template.name,
            templateLanguage: template.language,
          } as Prisma.InputJsonValue,
        },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { markedUnattended: false },
      }),
    ]);
    this.inboxEvents.publish(tenantId, conversationId);

    return {
      message,
      agentEnabled: conversation.agentEnabled,
      notice: 'WhatsApp aceptó la plantilla. Fuera de las 24 horas, espera la respuesta del cliente antes de enviar mensajes libres.',
    };
  }

  async ingestInboundWhatsApp(params: {
    phoneNumberId: string;
    tenantId?: string;
    channelId?: string;
    fromPhone: string;
    contactName?: string;
    externalMessageId?: string;
    whatsappReceivedAt?: number;
  } & ({ text: string; audioMediaId?: never } | { audioMediaId: string; text?: never })) {
    const channel = await this.prisma.channel.findFirst({
      where: {
        type: 'WHATSAPP',
        externalId: params.phoneNumberId,
        healthStatus: { in: ['CONNECTED', 'DEGRADED'] },
        ...(params.tenantId && params.channelId ? { tenantId: params.tenantId, id: params.channelId } : {}),
      },
    });

    if (!channel || (!params.channelId && (channel.metadata as Record<string, unknown> | null)?.onboarding === 'MANUAL')) {
      this.logger.warn(
        `No WhatsApp channel for phoneNumberId=${params.phoneNumberId}`,
      );
      return { ignored: true };
    }

    return this.ingestInbound(channel, {
      threadId: params.fromPhone,
      contactPhone: params.fromPhone,
      contactName: params.contactName,
      text: params.text,
      audioMediaId: params.audioMediaId,
      externalMessageId: params.externalMessageId,
      whatsappReceivedAt: params.whatsappReceivedAt,
    });
  }

  async ingestInboundInstagram(params: {
    accountId: string;
    senderId: string;
    text: string;
    externalMessageId?: string;
  }) {
    const channel = await this.prisma.channel.findFirst({
      where: { type: 'INSTAGRAM', externalId: params.accountId },
    });
    if (!channel || !(await isIntegrationActive(this.prisma, channel.tenantId, 'instagram'))) {
      this.logger.warn(`No active Instagram channel for accountId=${params.accountId}`);
      return { ignored: true };
    }

    return this.ingestInbound(channel, {
      threadId: params.senderId,
      contactPhone: null,
      text: params.text,
      externalMessageId: params.externalMessageId,
    });
  }

  private async ingestInbound(
    channel: Channel,
    params: {
      threadId: string;
      contactPhone: string | null;
      contactName?: string;
      text?: string;
      audioMediaId?: string;
      externalMessageId?: string;
      whatsappReceivedAt?: number;
    },
  ) {
    const now = new Date();
    const tenant = await this.prisma.tenant.findUnique({ where: { id: channel.tenantId }, select: { suspendedAt: true } });
    if (!tenant || tenant.suspendedAt) return { paused: true };
    const agentMode = await this.resolveChannelAiRuntimeMode(channel);
    const durable = Boolean(params.audioMediaId) || this.salesGateway.usesDurablePath(agentMode);
    if (params.externalMessageId && await this.salesGateway.isDuplicate(channel.tenantId, channel.id, params.externalMessageId)) return { duplicate: true };
    if (params.externalMessageId) {
      const duplicate = await this.prisma.message.findFirst({ where: { externalId: params.externalMessageId, direction: 'INBOUND', conversation: { tenantId: channel.tenantId, channelId: channel.id } }, select: { id: true } });
      if (duplicate) return { duplicate: true };
    }
    const existingConversation = await this.prisma.conversation.findUnique({
      where: {
        channelId_externalThreadId: {
          channelId: channel.id,
          externalThreadId: params.threadId,
        },
      },
    });

    if (!existingConversation) {
      await this.planLimits.assertCanStartConversation(channel.tenantId);
    }

    const text = params.audioMediaId ? WHATSAPP_AUDIO_PENDING : params.text;
    if (!text) return { ignored: true };
    const whatsappReceivedAt = channel.type === 'WHATSAPP' && params.externalMessageId &&
      params.whatsappReceivedAt && params.whatsappReceivedAt <= now.getTime()
      ? params.whatsappReceivedAt : undefined;
    const optOut = Boolean(whatsappReceivedAt && isReminderOptOut(text));
    const reminderCommand = optOut || Boolean(whatsappReceivedAt && isReminderConsent(text));

    const captured = await this.prisma.$transaction(async (tx) => {
    const conversation = await tx.conversation.upsert({
      where: {
        channelId_externalThreadId: {
          channelId: channel.id,
          externalThreadId: params.threadId,
        },
      },
      create: {
        tenantId: channel.tenantId,
        channelId: channel.id,
        externalThreadId: params.threadId,
        contactPhone: params.contactPhone,
        contactName: params.contactName,
        lastInboundAt: now,
        status: 'OPEN',
        agentEnabled: true,
        ...(optOut && { paymentRemindersOptedOutAt: now }),
        ...(reminderCommand && { markedUnattended: true }),
      },
      update: {
        contactName: params.contactName ?? undefined,
        lastInboundAt: now,
        status: 'OPEN',
        updatedAt: now,
        ...(optOut && { paymentRemindersOptedOutAt: now }),
        ...(reminderCommand && { markedUnattended: true }),
      },
    });

    const inbound = await tx.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'INBOUND',
        authorType: 'BUYER',
        body: text,
        ...(params.audioMediaId
          ? { metadata: { source: 'whatsapp_audio', mediaId: params.audioMediaId } }
          : reminderCommand && !optOut && whatsappReceivedAt
            ? { metadata: { whatsappReceivedAt, paymentReminderOrderId: readSalesState(conversation.salesState).orderId ?? null } }
            : {}),
        externalId: params.externalMessageId,
        inboundKey: params.externalMessageId ? `${channel.tenantId}/${channel.id}/${params.externalMessageId}` : undefined,
        enginePending: durable && !reminderCommand,
      },
    });
    if (channel.type === 'WHATSAPP') {
      await this.paymentReminders.cancelPending(tx, channel.tenantId, conversation.id,
        optOut ? 'OPT_OUT' : 'BUYER_REPLIED');
    }
    return { conversation, inbound };
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    });
    if (!captured) return { duplicate: true };
    const { conversation, inbound } = captured;
    if (params.externalMessageId) await this.salesGateway.rememberInbound(channel.tenantId, channel.id, params.externalMessageId);
    const tenantId = channel.tenantId;
    this.inboxEvents.publish(tenantId, conversation.id);

    await this.prisma.channel.update({
      where: { id: channel.id },
      data: { lastActiveAt: now, healthStatus: 'CONNECTED' },
    });

    if (reminderCommand) return { conversationId: conversation.id, agentSkipped: true };

    if (durable) {
      await this.salesGateway.buffered(tenantId, conversation.id, inbound.id);
      return { conversationId: conversation.id, buffered: true };
    }

    if (!conversation.agentEnabled) {
      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: { markedUnattended: true },
      });
      this.inboxEvents.publish(tenantId, conversation.id, 'conversation');
      return { conversationId: conversation.id, agentSkipped: true };
    }

    const earlier = await this.prisma.message.findMany({
      where: { conversationId: conversation.id, appointmentTurn: false, id: { not: inbound.id } },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT * 2,
      select: { authorType: true, body: true, metadata: true },
    });
    const context = buildAgentContext(earlier.reverse());

    const agentResult = await this.agentRuntime.generateReply({
      tenantId,
      channelId: channel.id,
      conversationId: conversation.id,
      inboundText: text,
      mode: 'production',
      customerName: conversation.contactName,
      customerPhone: conversation.contactPhone ?? params.contactPhone,
      history: context.history,
      shownImageProductIds: context.shownImageProductIds,
      allowAi: await this.planLimits.canUseAi(tenantId),
    });
    if (agentResult.usedAi) {
      await this.planLimits.recordAiReply(tenantId);
    }

    const send = agentResult.checkoutUrl
      ? await this.messenger.sendPaymentLink(channel, params.threadId, {
          text: agentResult.replyText,
          url: agentResult.checkoutUrl,
          footer: agentResult.orderRef ? `Pedido ${agentResult.orderRef}` : undefined,
        })
      : await this.messenger.sendText(channel, params.threadId, agentResult.replyText);
    const outboundExternalId = send?.messageId;
    if (send && !send.ok) {
      this.logger.warn(`Agent ${channel.type} send failed: ${send.error}`);
    }
    const metadata = channel.type === 'WHATSAPP' ? asWhatsAppMetadata(channel.metadata) : null;

    await this.prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        authorType: 'SALES_AGENT',
        body: agentResult.replyText,
        externalId: outboundExternalId,
        metadata: {
          tools: agentResult.tools,
          usedCatalog: agentResult.usedCatalog,
          escalate: agentResult.escalate,
          orderId: agentResult.orderId ?? null,
          checkoutUrl: agentResult.checkoutUrl ?? null,
        } as Prisma.InputJsonValue,
      },
    });
    this.inboxEvents.publish(tenantId, conversation.id);

    for (const image of channel.type === 'WHATSAPP' ? agentResult.images : []) {
      let imageExternalId: string | undefined;
      if (metadata) {
        const send = await this.metaWhatsApp.sendImageMessage({
          phoneNumberId: metadata.phoneNumberId,
          accessToken: metadata.accessToken,
          ...(metadata.appSecretEnc ? { appSecretEnc: metadata.appSecretEnc } : {}),
          toPhone: params.threadId,
          caption: image.caption,
          cacheKey: image.paymentQr ? this.media.messagingImageCacheKey(image.imageUrl, true) : image.imageUrl,
          loadJpeg: () => this.media.jpegForMessaging(tenantId, image.imageUrl, image.paymentQr),
        });
        if (!send.ok) {
          this.logger.warn(`Agent WhatsApp image failed: ${send.error}`);
          continue;
        }
        imageExternalId = send.messageId;
      }
      await this.prisma.message.create({
        data: {
          conversationId: conversation.id,
          direction: 'OUTBOUND',
          authorType: 'SALES_AGENT',
          body: image.caption,
          externalId: imageExternalId,
          metadata: {
            kind: 'image',
            imageUrl: image.imageUrl,
            ...(image.productId && { productId: image.productId }),
          } as Prisma.InputJsonValue,
        },
      });
      this.inboxEvents.publish(tenantId, conversation.id);
    }

    if (agentResult.escalate) {
      const newlyUnattended = await this.prisma.conversation.updateMany({
        where: { id: conversation.id, tenantId, markedUnattended: false },
        data: { markedUnattended: true },
      });
      if (agentResult.pauseOnHandoff) {
        await this.prisma.conversation.update({
          where: { id: conversation.id },
          data: { agentEnabled: false, status: 'PAUSED' },
        });
      }
      this.inboxEvents.publish(tenantId, conversation.id, 'conversation');
      if (newlyUnattended.count) {
        // Not awaited: an email provider outage must not delay or fail the channel webhook.
        void this.emails
          .sendHandoffAlert(tenantId, conversation.id, agentResult.pauseOnHandoff)
          .catch((error: unknown) =>
            this.logger.warn(`Handoff alert failed: ${error instanceof Error ? error.name : 'unknown error'}`),
          );
      }
    }

    return {
      conversationId: conversation.id,
      escalate: agentResult.escalate,
      usedCatalog: agentResult.usedCatalog,
    };
  }

  isWithinMessagingWindow(lastInboundAt: Date | null | undefined): boolean {
    return this.getMessagingWindow(lastInboundAt).canSendFreeForm;
  }

  private getMessagingWindow(lastInboundAt: Date | null | undefined) {
    if (!lastInboundAt) {
      return {
        canSendFreeForm: false,
        closesAt: null as string | null,
        reason: 'Sin mensaje entrante reciente del cliente.',
      };
    }
    const closesAt = new Date(lastInboundAt.getTime() + WHATSAPP_WINDOW_MS);
    const canSendFreeForm = closesAt.getTime() > Date.now();
    return {
      canSendFreeForm,
      closesAt: closesAt.toISOString(),
      reason: canSendFreeForm
        ? null
        : 'Ventana de 24h de Meta cerrada. Usa una plantilla aprobada.',
    };
  }

  /** Channel agent override, else primary tenant agent, else inherit. */
  private async resolveChannelAiRuntimeMode(
    channel: Channel,
  ): Promise<string> {
    if (channel.salesAgentId) {
      const assigned = await this.prisma.salesAgent.findFirst({
        where: { id: channel.salesAgentId, tenantId: channel.tenantId },
        select: { aiRuntimeMode: true },
      });
      if (assigned?.aiRuntimeMode) return assigned.aiRuntimeMode;
    }
    const primary = await this.prisma.salesAgent.findFirst({
      where: { tenantId: channel.tenantId },
      orderBy: { createdAt: 'asc' },
      select: { aiRuntimeMode: true },
    });
    return primary?.aiRuntimeMode ?? 'inherit';
  }

  private async ensureOwnership(tenantId: string, conversationId: string) {
    const found = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException('Conversación no encontrada.');
    }
  }
}
