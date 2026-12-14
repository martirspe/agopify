import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Channel, Message, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  SalesAgentRuntimeService,
  AgentReplyResult,
} from '../agent-runtime/sales-agent-runtime.service';
import { SalesConversationLock } from '../agent-runtime/sales-lock.service';
import { SalesMemoryService } from '../agent-runtime/sales-memory.service';
import { mergeCustomerMemory } from '../agent-runtime/memory-policy';
import {
  readSalesState,
  observeBuyer,
  SalesState,
} from '../agent-runtime/sales-state';
import { buildAgentContext } from '../agent-runtime/conversation-context';
import { ConversionInfrastructure } from '../conversion/conversion-infrastructure.service';
import { ChannelMessengerService } from '../channels/channel-messenger.service';
import { MetaWhatsAppClient } from '../channels/meta-whatsapp.client';
import { asWhatsAppMetadata } from '../channels/whatsapp-metadata';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { MediaService } from '../catalog/media.service';
import { OrderEmailService } from '../checkout/order-email.service';
import { InboxEventsService } from './inbox-events.service';
import {
  isShadowAiCore,
  usesDurableAiCore,
} from '../agent-runtime/ai-runtime-mode';
import { sanitizeShadowArtifacts } from '../agent-runtime/shadow-delivery';
import { recordSecurityEvent } from '../agent-runtime/security-events';
import { readAppointmentCommand } from '../appointments/appointment-command';
import { AppointmentsService } from '../appointments/appointments.service';
import { OpenAiTranscriptionService } from '../ai-models/openai-transcription.service';
import { readWhatsAppAudio, WHATSAPP_AUDIO_RETRY, WHATSAPP_AUDIO_UNREADABLE } from './whatsapp-audio';
import { LeadScoringService } from '../agent-runtime/lead-scoring.service';
import { extractBuyerIntents } from '../agent-runtime/buyer-intents';
import { salesDebounceMs } from '../agent-runtime/sales-debounce';

@Injectable()
export class SalesGatewayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SalesGatewayService.name);
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopped = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly runtime: SalesAgentRuntimeService,
    private readonly locks: SalesConversationLock,
    private readonly memory: SalesMemoryService,
    private readonly infra: ConversionInfrastructure,
    private readonly messenger: ChannelMessengerService,
    private readonly whatsapp: MetaWhatsAppClient,
    private readonly limits: PlanLimitsService,
    private readonly media: MediaService,
    private readonly events: InboxEventsService,
    private readonly emails: OrderEmailService,
    private readonly appointments: AppointmentsService,
    private readonly transcription: OpenAiTranscriptionService,
    private readonly leadScoring: LeadScoringService,
  ) {}
  /** Global default when the agent uses `inherit`. Prefer `usesDurablePath`. */
  get enabled(): boolean {
    return this.usesDurablePath('inherit');
  }

  usesDurablePath(agentAiRuntimeMode?: string | null): boolean {
    return usesDurableAiCore(
      this.config.get('SALES_ENGINE_MODE', 'ai-core'),
      agentAiRuntimeMode,
    );
  }

  isShadowPath(agentAiRuntimeMode?: string | null): boolean {
    return isShadowAiCore(
      this.config.get('SALES_ENGINE_MODE', 'ai-core'),
      agentAiRuntimeMode,
    );
  }
  async isDuplicate(
    tenantId: string,
    channelId: string,
    messageId: string,
  ): Promise<boolean> {
    try {
      return (
        (await this.infra.redis?.get(
          `wa:processed:${tenantId}:${channelId}:${messageId}`,
        )) === '1'
      );
    } catch {
      return false;
    }
  }
  async rememberInbound(
    tenantId: string,
    channelId: string,
    messageId: string,
  ): Promise<void> {
    try {
      await this.infra.redis?.set(
        `wa:processed:${tenantId}:${channelId}:${messageId}`,
        '1',
        'EX',
        86400,
      );
    } catch {
      /* Unique inboundKey persists independently. */
    }
  }
  onModuleInit(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      void this.drain().catch(() =>
        this.logger.warn('Sales inbox worker unavailable'),
      );
    }, 500);
    this.timer.unref();
  }
  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  async buffered(
    tenantId: string,
    conversationId: string,
    messageId: string,
  ): Promise<void> {
    // Redis records the hot buffer; PostgreSQL remains durable if Redis loses the key.
    try {
      await this.infra.redis?.rpush(
        `wa:buffer:${tenantId}:${conversationId}`,
        messageId,
      );
      await this.infra.redis?.expire(
        `wa:buffer:${tenantId}:${conversationId}`,
        120,
      );
    } catch {
      /* Durable inbox is enough. */
    }
  }
  private get debounceMs(): number {
    return salesDebounceMs(this.config);
  }

  async drain(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      const debounce = this.debounceMs;
      const quietSince = new Date(Date.now() - debounce);
      const [pending, unfinished] = await Promise.all([
        this.prisma.message.findMany({
          where: {
            enginePending: true,
            conversation: {
              tenant: { suspendedAt: null },
              ...(debounce > 0 && {
                messages: {
                  none: { enginePending: true, createdAt: { gt: quietSince } },
                },
              }),
            },
          },
          orderBy: { createdAt: 'asc' },
          take: 100,
          select: {
            conversationId: true,
            conversation: { select: { tenantId: true } },
          },
          distinct: ['conversationId'],
        }),
        this.prisma.salesEngineTurn.findMany({
          where: {
            status: { in: ['STARTED', 'READY', 'SENDING'] },
            tenant: { suspendedAt: null },
          },
          take: 20,
          orderBy: { updatedAt: 'asc' },
          select: { tenantId: true, conversationId: true },
        }),
      ]);
      const conversations = new Map(
        [
          ...unfinished,
          ...pending.map((m) => ({
            tenantId: m.conversation.tenantId,
            conversationId: m.conversationId,
          })),
        ].map((c) => [`${c.tenantId}/${c.conversationId}`, c]),
      );
      // Long advisory transactions reserve pool connections; concurrency must leave room for queries.
      const slots = Math.min(
        conversations.size,
        Number(this.config.get('SALES_GATEWAY_CONCURRENCY', 1)),
      );
      const candidates = conversations.values();
      const runSlot = async () => {
        while (!this.stopped) {
          const next = candidates.next();
          if (next.done) return;
          const { tenantId, conversationId } = next.value;
          if (await this.tryProcess(tenantId, conversationId)) return;
        }
      };
      await Promise.allSettled(Array.from({ length: slots }, runSlot));
    } finally {
      this.busy = false;
    }
  }

  async process(tenantId: string, conversationId: string): Promise<void> {
    await this.tryProcess(tenantId, conversationId);
  }

  private async prepareAudio(
    channel: Channel,
    message: Message,
    assertOwned: () => Promise<void>,
  ): Promise<Message> {
    const source = readWhatsAppAudio(message.metadata);
    if (!source?.mediaId || channel.type !== 'WHATSAPP') return message;
    const connection = asWhatsAppMetadata(channel.metadata);
    let transcript: string | null = null;
    if (connection && connection.phoneNumberId === channel.externalId) {
      try {
        const audio = await this.whatsapp.downloadAudio(source.mediaId, connection);
        if (audio) transcript = await this.transcription.transcribe(audio);
      } catch {
        this.logger.warn('WhatsApp audio transcription unavailable');
      }
    }
    await assertOwned();
    const body = transcript ?? WHATSAPP_AUDIO_UNREADABLE;
    const metadata = { source: 'whatsapp_audio', unreadable: !transcript };
    await this.prisma.message.updateMany({
      where: {
        id: message.id,
        enginePending: true,
        conversation: { id: message.conversationId, tenantId: channel.tenantId, channelId: channel.id },
      },
      data: { body, metadata },
    });
    this.events.publish(channel.tenantId, message.conversationId);
    return { ...message, body, metadata };
  }

  /** A slot is consumed once the lock owner enters, even if the inbox changed. */
  private async tryProcess(
    tenantId: string,
    conversationId: string,
  ): Promise<boolean> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { suspendedAt: true } });
    if (!tenant || tenant.suspendedAt) return false;
    let acquired = false;
    await this.locks.run(tenantId, conversationId, async (assertOwned) => {
      acquired = true;
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: conversationId, tenantId },
        include: { channel: true },
      });
      if (!conversation || conversation.channel.type === 'TIKTOK_LIVE') return;
      const agentMode = await this.resolveAgentAiRuntimeMode(
        tenantId,
        conversation.channel.salesAgentId,
      );
      const shadow = this.isShadowPath(agentMode);
      const unfinished = await this.prisma.salesEngineTurn.findFirst({
        where: {
          tenantId,
          conversationId,
          status: { in: ['STARTED', 'READY', 'SENDING'] },
        },
        orderBy: { createdAt: 'asc' },
      });
      if (unfinished) {
        if (unfinished.status === 'READY' && conversation.agentEnabled) {
          await this.deliver(
            tenantId,
            conversationId,
            unfinished.id,
            unfinished.response as unknown as AgentReplyResult,
            assertOwned,
            shadow,
          );
        } else {
          // Obtaining the PG lock proves there is no live owner of this interrupted turn.
          await this.failTurn(
            tenantId,
            conversationId,
            unfinished.id,
            unfinished.inboundIds,
            'interrupted_turn',
          );
        }
        return;
      }
      const queued = await this.prisma.message.findMany({
        where: {
          conversationId,
          enginePending: true,
          conversation: { tenantId },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 20,
      });
      if (!queued.length) return;
      const latest = await this.prisma.message.findFirst({
        where: {
          conversationId,
          enginePending: true,
          conversation: { tenantId },
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      });
      const debounce = this.debounceMs;
      if (debounce > 0 && Date.now() - latest!.createdAt.getTime() < debounce)
        return;
      // Process at most one transcription per lease, with adjacent text in the same turn.
      const firstAudio = queued.findIndex((message) => readWhatsAppAudio(message.metadata));
      let pending = queued;
      let unreadableAudio = false;
      if (firstAudio >= 0) {
        const audio = await this.prepareAudio(conversation.channel, queued[firstAudio], assertOwned);
        const secondAudio = queued.findIndex((message, index) =>
          index > firstAudio && readWhatsAppAudio(message.metadata),
        );
        queued[firstAudio] = audio;
        pending = secondAudio < 0 ? queued : queued.slice(0, secondAudio);
        if (readWhatsAppAudio(audio.metadata)?.unreadable) {
          // A failed audio gets its own reply. Text stays eligible for the normal runtime.
          pending = queued.slice(0, Math.max(1, firstAudio));
          unreadableAudio = firstAudio === 0;
        }
      }
      if (!conversation.agentEnabled) {
        await this.prisma.message.updateMany({
          where: {
            id: { in: pending.map((m) => m.id) },
            conversation: { tenantId },
          },
          data: { enginePending: false },
        });
        await this.prisma.conversation.updateMany({
          where: { id: conversationId, tenantId },
          data: { markedUnattended: true },
        });
        return;
      }
      const turn = await this.prisma.salesEngineTurn.create({
        data: {
          tenantId,
          conversationId,
          inboundIds: pending.map((m) => m.id),
        },
      });
      try {
        const assertActive = async () => {
          await assertOwned();
          if (this.stopped) throw new Error('SALES_GATEWAY_STOPPED');
          const active = await this.prisma.conversation.findFirst({
            where: { id: conversationId, tenantId, agentEnabled: true, tenant: { suspendedAt: null } },
            select: { id: true },
          });
          if (!active) throw new Error('SALES_AGENT_PAUSED');
        };
        const earlier = await this.prisma.message.findMany({
          where: {
            conversationId,
            enginePending: false,
            appointmentTurn: false,
            createdAt: { lte: pending[0].createdAt },
            conversation: { tenantId },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: Number(this.config.get('SALES_RECENT_MESSAGES_LIMIT', 20)) * 2,
          select: { authorType: true, body: true, metadata: true },
        });
        const context = buildAgentContext(
          earlier.reverse(),
          Number(this.config.get('SALES_RECENT_MESSAGES_LIMIT', 20)),
        );
        const customerKey = this.memory.customerKey(
          conversation.channelId,
          conversation.externalThreadId ?? conversationId,
        );
        const state = await this.memory.readState(
          tenantId,
          conversationId,
          readSalesState(conversation.salesState),
        );
        if (!(conversation.salesState as Partial<SalesState>)?.version) {
          // One-time hydration for legacy conversations. Read in pages, preserve facts without a giant prompt.
          let after: string | undefined;
          for (;;) {
            const old = await this.prisma.message.findMany({
              where: {
                conversationId,
                conversation: { tenantId },
                enginePending: false,
                appointmentTurn: false,
                authorType: 'BUYER',
                createdAt: { lte: pending[0].createdAt },
              },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              take: 100,
              ...(after ? { cursor: { id: after }, skip: 1 } : {}),
            });
            if (!old.length) break;
            for (const message of old)
              Object.assign(
                state,
                observeBuyer(
                  state,
                  message.body,
                  message.id,
                  message.createdAt,
                ),
              );
            after = old.at(-1)!.id;
            await assertActive();
          }
        }
        {
          const memoryFacts = await this.memory.loadCustomer(
            tenantId,
            customerKey,
          );
          Object.assign(state, mergeCustomerMemory(state, memoryFacts));
        }
        if (state.stage === 'HUMAN_HANDOFF') {
          state.stage = 'DISCOVERY';
          state.handoffReason = undefined;
        }
        if (state.orderId) {
          const order = await this.prisma.order.findFirst({
            where: { id: state.orderId, tenantId, conversationId },
            select: { status: true },
          });
          state.paymentStatus = order?.status;
          if (
            order &&
            ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'].includes(
              order.status,
            )
          )
            state.stage = 'WON';
        }
        const inboundTexts = pending.map((message) => message.body);
        const appointmentCommand = !unreadableAudio && !shadow && conversation.channel.type === 'WHATSAPP'
          ? readAppointmentCommand(inboundTexts) : undefined;
        if (appointmentCommand) await assertActive();
        const appointment = appointmentCommand && await this.appointments.reply({
          tenantId, channelId: conversation.channelId, conversationId,
        }, appointmentCommand);
        const result: AgentReplyResult = unreadableAudio ? {
          replyText: WHATSAPP_AUDIO_RETRY,
          usedCatalog: false,
          escalate: false,
          pauseOnHandoff: false,
          tools: [],
          images: [],
        } : appointment ? {
          replyText: appointment.text,
          usedCatalog: false,
          escalate: false,
          pauseOnHandoff: false,
          tools: [],
          images: [],
          trace: { capability: 'appointments', outcome: appointment.outcome },
        } : await this.runtime.generateReply({
          tenantId,
          channelId: conversation.channelId,
          conversationId,
          inboundText: inboundTexts.join('\n'),
          messageId: turn.id,
          salesState: state,
          customerName: conversation.contactName,
          customerPhone: conversation.contactPhone,
          history: context.history,
          shownImageProductIds: context.shownImageProductIds,
          allowAi: await this.limits.canUseAi(tenantId),
          assertOwned: assertActive,
          mode: shadow ? 'shadow' : 'production',
        });
        await assertActive();
        if (result.usedAi) await this.limits.recordAiReply(tenantId);
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.salesEngineTurn.updateMany({
            where: { id: turn.id, tenantId, status: 'STARTED' },
            data: {
              status: 'READY',
              response: JSON.parse(
                JSON.stringify(result),
              ) as Prisma.InputJsonValue,
              trace: JSON.parse(
                JSON.stringify(result.trace ?? {}),
              ) as Prisma.InputJsonValue,
            },
          });
          if (!claimed.count) throw new Error('SALES_TURN_INTERRUPTED');
          const active = await tx.conversation.updateMany({
            where: { id: conversationId, tenantId, agentEnabled: true },
            data: unreadableAudio ? { updatedAt: new Date() } : {
              salesState: appointment ? conversation.salesState as Prisma.InputJsonValue
                : result.salesState as unknown as Prisma.InputJsonValue,
            },
          });
          if (!active.count) throw new Error('SALES_AGENT_PAUSED');
          if (!shadow && !appointment && result.salesState) {
            await this.leadScoring.record(
              tx, tenantId, conversationId, pending.at(-1)!.id, result.salesState,
              inboundTexts.some((text) => extractBuyerIntents(text).intents.includes('purchase_intent')),
              readSalesState(conversation.salesState),
            );
          }
          await tx.message.updateMany({
            where: {
              id: { in: pending.map((m) => m.id) },
              conversation: { tenantId },
            },
            data: { enginePending: false, ...(appointment ? { appointmentTurn: true } : {}) },
          });
        });
        if (result.salesState) {
          await this.memory.cacheState(
            tenantId,
            conversationId,
            result.salesState,
          );
          await this.memory.saveCustomer(
            tenantId,
            customerKey,
            result.salesState,
          );
        }
        await this.deliver(
          tenantId,
          conversationId,
          turn.id,
          result,
          assertActive,
          shadow,
        );
        try {
          await this.infra.redis?.del(
            `wa:buffer:${tenantId}:${conversationId}`,
          );
        } catch {
          /* Optional. */
        }
      } catch (error) {
        this.logger.warn(
          JSON.stringify({
            event: 'sales_turn_failed',
            tenantId,
            conversationId,
            traceId: turn.id,
            errorClass: error instanceof Error ? error.name : 'unknown',
            databaseCode:
              error instanceof Prisma.PrismaClientKnownRequestError
                ? error.code
                : undefined,
          }),
        );
        await this.failTurn(
          tenantId,
          conversationId,
          turn.id,
          pending.map((m) => m.id),
          error instanceof Error && error.message === 'SALES_AGENT_PAUSED'
            ? 'operator_pause'
            : error instanceof Error && error.message === 'SALES_GATEWAY_STOPPED'
              ? 'gateway_stopped'
              : 'turn_failed',
        );
      }
    });
    return acquired;
  }

  private async deliver(
    tenantId: string,
    conversationId: string,
    turnId: string,
    result: AgentReplyResult,
    assertOwned: () => Promise<void>,
    shadow = false,
  ): Promise<void> {
    await assertOwned();
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId, agentEnabled: true },
      include: { channel: true },
    });
    if (
      !conversation ||
      !this.messenger.recipientOf(conversation.channel, conversation) ||
      this.stopped ||
      !conversation.lastInboundAt ||
      Date.now() - conversation.lastInboundAt.getTime() >= 86400000
    ) {
      await this.failTurn(
        tenantId,
        conversationId,
        turnId,
        [],
        'delivery_not_allowed',
      );
      return;
    }
    const recipient = this.messenger.recipientOf(
      conversation.channel,
      conversation,
    )!;
    const claimed = await this.prisma.salesEngineTurn.updateMany({
      where: { id: turnId, tenantId, status: 'READY' },
      data: { status: 'SENDING' },
    });
    if (!claimed.count) return;
    // Shadow: persist the would-be reply for comparison; never call Meta.
    if (shadow) {
      const safe = sanitizeShadowArtifacts({
        orderId: result.orderId,
        checkoutUrl: result.checkoutUrl,
      });
      if (safe.blocked.length) {
        recordSecurityEvent({
          code: 'shadow_live_artifact_blocked',
          tenantId,
          conversationId,
          resource: 'sales_engine_turn',
          detail: safe.blocked.join(','),
        });
      }
      await this.prisma.$transaction([
        this.prisma.message.create({
          data: {
            conversationId,
            direction: 'OUTBOUND',
            authorType: 'SALES_AGENT',
            body: result.replyText,
            metadata: JSON.parse(
              JSON.stringify({
                shadow: true,
                tools: result.tools,
                usedCatalog: result.usedCatalog,
                escalate: result.escalate,
                orderId: safe.orderId,
                checkoutUrl: safe.checkoutUrl,
                engineTurnId: turnId,
              }),
            ) as Prisma.InputJsonValue,
          },
        }),
        this.prisma.salesEngineTurn.updateMany({
          where: { id: turnId, tenantId, status: 'SENDING' },
          data: { status: 'SENT' },
        }),
      ]);
      this.logger.log(
        JSON.stringify({
          event: 'sales_shadow_recorded',
          tenantId,
          conversationId,
          turnId,
        }),
      );
      this.events.publish(tenantId, conversationId);
      return;
    }
    const deliveryStarted = performance.now();
    const send = await (result.checkoutUrl
      ? this.messenger.sendPaymentLink(conversation.channel, recipient, {
          text: result.replyText,
          url: result.checkoutUrl,
          footer: result.orderRef ? `Pedido ${result.orderRef}` : undefined,
        })
      : this.messenger.sendText(conversation.channel, recipient, result.replyText)
    ).catch(() => ({ ok: false as const, messageId: undefined }));
    const channelDelivery = {
      channel: conversation.channel.type,
      outcome: send?.ok ? 'ACCEPTED' : send === null ? 'UNAVAILABLE' : 'UNCONFIRMED',
      latencyMs: Math.round(performance.now() - deliveryStarted),
    };
    if (!send?.ok) {
      await this.failTurn(
        tenantId,
        conversationId,
        turnId,
        [],
        'delivery_uncertain',
        channelDelivery,
      );
      return;
    }
    // Commit confirmation immediately. A crash during later images cannot resend the text/payment link.
    await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId,
          direction: 'OUTBOUND',
          authorType: 'SALES_AGENT',
          body: result.replyText,
          appointmentTurn: result.trace?.capability === 'appointments',
          externalId: send.messageId,
          metadata: JSON.parse(
            JSON.stringify({
              tools: result.tools,
              usedCatalog: result.usedCatalog,
              escalate: result.escalate,
              orderId: result.orderId ?? null,
              checkoutUrl: result.checkoutUrl ?? null,
              engineTurnId: turnId,
            }),
          ) as Prisma.InputJsonValue,
        },
      }),
      this.prisma.salesEngineTurn.updateMany({
        where: { id: turnId, tenantId, status: 'SENDING' },
        data: {
          status: 'SENT',
          trace: JSON.parse(JSON.stringify({ ...result.trace, channelDelivery })) as Prisma.InputJsonValue,
        },
      }),
    ]);
    this.events.publish(tenantId, conversationId);
    const metadata = asWhatsAppMetadata(conversation.channel.metadata);
    for (const image of conversation.channel.type === 'WHATSAPP'
      ? result.images
      : []) {
      await assertOwned();
      if (
        !(await this.prisma.conversation.findFirst({
          where: { id: conversationId, tenantId, agentEnabled: true },
          select: { id: true },
        }))
      )
        break;
      if (!metadata) continue;
      const sent = await this.whatsapp.sendImageMessage({
        phoneNumberId: metadata.phoneNumberId,
        accessToken: metadata.accessToken,
        ...(metadata.appSecretEnc ? { appSecretEnc: metadata.appSecretEnc } : {}),
        toPhone: recipient,
        caption: image.caption,
        cacheKey: image.paymentQr ? this.media.messagingImageCacheKey(image.imageUrl, true) : image.imageUrl,
        loadJpeg: () => this.media.jpegForMessaging(tenantId, image.imageUrl, image.paymentQr),
      });
      if (!sent.ok) continue;
      await this.prisma.message.create({
        data: {
          conversationId,
          direction: 'OUTBOUND',
          authorType: 'SALES_AGENT',
          body: image.caption,
          externalId: sent.messageId,
          metadata: {
            kind: 'image',
            imageUrl: image.imageUrl,
            ...(image.productId && { productId: image.productId }),
          },
        },
      });
      this.events.publish(tenantId, conversationId);
    }
    if (result.escalate) {
      await this.prisma.conversation.updateMany({
        where: { id: conversationId, tenantId },
        data: {
          markedUnattended: true,
          ...(result.pauseOnHandoff
            ? { agentEnabled: false, status: 'PAUSED' }
            : {}),
        },
      });
      this.events.publish(tenantId, conversationId, 'conversation');
      void this.emails
        .sendHandoffAlert(tenantId, conversationId, result.pauseOnHandoff)
        .catch(() => this.logger.warn('Sales handoff alert unavailable'));
    }
  }
  private async failTurn(
    tenantId: string,
    conversationId: string,
    turnId: string,
    inboundIds: string[],
    errorCode: string,
    channelDelivery?: Prisma.InputJsonObject,
  ): Promise<void> {
    // No blind retry: a previous action may already have committed or Meta may have accepted a send.
    // agentEnabled is never flipped here — only Inbox "Pausar IA" (or pause-on-handoff) may pause the agent.
    const current = await this.prisma.salesEngineTurn.findFirst({
      where: { id: turnId, tenantId },
    });
    if (current?.status === 'SENT') return;
    const row = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: { salesState: true },
    });
    const state = readSalesState(row?.salesState);
    const operatorPaused = errorCode === 'operator_pause';
    if (!operatorPaused) {
      state.stage = 'HUMAN_HANDOFF';
      state.handoffReason = errorCode;
      state.nextBestAction = 'handoff_to_human';
      state.summary.nextStep = `operator_review:${errorCode}`;
    }
    await this.prisma.$transaction([
      this.prisma.salesEngineTurn.updateMany({
        where: { id: turnId, tenantId },
        data: {
          status: current?.status === 'SENDING' ? 'UNKNOWN' : 'FAILED',
          trace: channelDelivery ? {
            ...(current?.trace && typeof current.trace === 'object' && !Array.isArray(current.trace)
              ? current.trace : {}),
            errorCode,
            channelDelivery,
          } : { errorCode },
        },
      }),
      this.prisma.message.updateMany({
        where: { id: { in: inboundIds }, conversation: { tenantId } },
        data: { enginePending: false },
      }),
      this.prisma.conversation.updateMany({
        where: { id: conversationId, tenantId },
        data: {
          markedUnattended: true,
          ...(!operatorPaused ? { salesState: state } : {}),
        },
      }),
    ]);
    this.events.publish(tenantId, conversationId, 'conversation');
    this.logger.warn(
      JSON.stringify({
        event: 'sales_turn_requires_review',
        tenantId,
        conversationId,
        traceId: turnId,
        errorCode,
      }),
    );
  }

  private async resolveAgentAiRuntimeMode(
    tenantId: string,
    salesAgentId: string | null,
  ): Promise<string> {
    if (salesAgentId) {
      const assigned = await this.prisma.salesAgent.findFirst({
        where: { id: salesAgentId, tenantId },
        select: { aiRuntimeMode: true },
      });
      if (assigned?.aiRuntimeMode) return assigned.aiRuntimeMode;
    }
    const primary = await this.prisma.salesAgent.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
      select: { aiRuntimeMode: true },
    });
    return primary?.aiRuntimeMode ?? 'inherit';
  }
}
