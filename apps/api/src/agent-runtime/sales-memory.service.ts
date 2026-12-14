import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ConversionInfrastructure } from '../conversion/conversion-infrastructure.service';
import { durableCustomerFacts } from './memory-policy';
import {
  ExplicitFact,
  matchExplicitPreference,
  readSalesState,
  SalesState,
} from './sales-state';
import { SalesConversationLock } from './sales-lock.service';

@Injectable()
export class SalesMemoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly infra: ConversionInfrastructure,
    private readonly config: ConfigService,
    private readonly lock: SalesConversationLock,
  ) {}
  customerKey(channelId: string, thread: string): string {
    return createHash('sha256').update(`${channelId}/${thread}`).digest('hex');
  }

  async loadCustomer(
    tenantId: string,
    customerKey: string,
  ): Promise<Record<string, ExplicitFact>> {
    // PostgreSQL expiry is authoritative even when Redis is stale.
    const memory = await this.prisma.salesCustomerMemory.findFirst({
      where: { tenantId, customerKey, expiresAt: { gt: new Date() } },
    });
    return (memory?.facts as Record<string, ExplicitFact>) ?? {};
  }

  async loadExplicitPreference(
    tenantId: string,
    channelId: string,
    thread: string,
    conversationId?: string,
  ) {
    const facts = await this.loadCustomer(
      tenantId,
      this.customerKey(channelId, thread),
    );
    const fact = facts.explicitPreference;
    if (
      fact?.scope !== 'customer' ||
      fact.confidence !== 1 ||
      typeof fact.value !== 'string' ||
      !fact.value.trim() ||
      typeof fact.timestamp !== 'string' ||
      !Number.isFinite(Date.parse(fact.timestamp)) ||
      (fact.expiresAt !== undefined &&
        !(Date.parse(fact.expiresAt) > Date.now()))
    ) {
      return null;
    }
    const evidence =
      conversationId && fact.source && fact.source !== 'operator'
        ? await this.preferenceEvidence(tenantId, conversationId, fact)
        : null;
    return {
      value: fact.value,
      statedAt: fact.timestamp,
      ...(evidence && { evidence }),
    };
  }

  private async preferenceEvidence(
    tenantId: string,
    conversationId: string,
    fact: ExplicitFact,
  ) {
    const turn = await this.prisma.salesEngineTurn.findFirst({
      where: { id: fact.source, tenantId, conversationId },
      select: { inboundIds: true },
    });
    const inboundIds = turn?.inboundIds ?? [fact.source];
    const messages = await this.prisma.message.findMany({
      where: {
        id: { in: inboundIds },
        conversationId,
        conversation: { tenantId },
        authorType: 'BUYER',
        direction: 'INBOUND',
      },
      select: { id: true, body: true, createdAt: true },
    });
    if (messages.length !== inboundIds.length) return null;
    const bodies = new Map(
      messages.map((message) => [message.id, message.body]),
    );
    const original = matchExplicitPreference(
      inboundIds.map((id) => bodies.get(id)).join('\n'),
    );
    const matches = messages.flatMap((message) => {
      const match = matchExplicitPreference(message.body);
      return match?.[1] === fact.value && match[0] === original?.[0]
        ? [{ excerpt: match[0].trim(), receivedAt: message.createdAt }]
        : [];
    });
    return matches.length === 1 ? matches[0] : null;
  }

  async saveCustomer(
    tenantId: string,
    customerKey: string,
    state: SalesState,
  ): Promise<void> {
    const facts = durableCustomerFacts(state.customerFacts);
    if (!Object.keys(facts).length) return;
    const ttl =
      Number(this.config.get('SALES_CUSTOMER_MEMORY_TTL_DAYS', 90)) * 86400000;
    const expiresAt = new Date(Date.now() + ttl);
    const data = Object.fromEntries(
      Object.entries(facts).map(([k, v]) => [
        k,
        { ...v, expiresAt: expiresAt.toISOString() },
      ]),
    );
    await this.prisma.salesCustomerMemory.upsert({
      where: { tenantId_customerKey: { tenantId, customerKey } },
      create: { tenantId, customerKey, facts: data, expiresAt },
      update: { facts: data, expiresAt },
    });
  }

  async changeExplicitPreference(
    tenantId: string,
    conversationId: string,
    actorId: string,
    statedAt: string,
    value: string | null,
  ) {
    const where = { id: conversationId, tenantId, channel: { tenantId } };
    const changed = await this.lock.run(
      tenantId,
      conversationId,
      async (assertOwned) => {
        await assertOwned();
        return this.prisma.$transaction(async (tx) => {
          const conversation = await tx.conversation.findFirst({
            where,
            select: {
              channelId: true,
              externalThreadId: true,
              salesState: true,
            },
          });
          if (!conversation)
            throw new NotFoundException('Conversación no encontrada.');
          const customerKey = this.customerKey(
            conversation.channelId,
            conversation.externalThreadId ?? conversationId,
          );
          const memoryWhere = {
            tenantId_customerKey: { tenantId, customerKey },
          };
          const memory = await tx.salesCustomerMemory.findUnique({
            where: memoryWhere,
          });
          const facts = (memory?.facts ?? {}) as Record<string, ExplicitFact>;
          const previous = facts.explicitPreference;
          const now = new Date();
          if (
            !memory ||
            memory.expiresAt <= now ||
            previous?.timestamp !== statedAt ||
            (previous.expiresAt !== undefined &&
              !(Date.parse(previous.expiresAt) > now.getTime()))
          ) {
            throw new ConflictException(
              'La preferencia cambió o venció. Vuelve a abrir el perfil.',
            );
          }
          const state = readSalesState(conversation.salesState);
          delete facts.explicitPreference;
          delete state.customerFacts.explicitPreference;
          delete state.answeredQuestions.explicitPreference;
          delete state.summary.confirmedFacts.explicitPreference;
          if (value !== null) {
            const corrected: ExplicitFact = {
              ...previous,
              value,
              source: 'operator',
              timestamp: now.toISOString(),
            };
            facts.explicitPreference = corrected;
            state.customerFacts.explicitPreference = corrected;
            state.answeredQuestions.explicitPreference = value;
            state.summary.confirmedFacts.explicitPreference = value;
          }
          await tx.salesCustomerMemory.update({
            where: memoryWhere,
            data: { facts },
          });
          const updated = await tx.conversation.updateMany({
            where,
            data: { salesState: state },
          });
          if (!updated.count)
            throw new NotFoundException('Conversación no encontrada.');
          await tx.customerPreferenceChange.create({
            data: {
              tenantId,
              conversationId,
              actorId,
              action: value === null ? 'REMOVED' : 'CORRECTED',
            },
          });
          return { updated: true };
        });
      },
    );
    if (!changed)
      throw new ConflictException(
        'Ago está procesando la conversación. Inténtalo de nuevo.',
      );
    return changed;
  }

  async cacheState(
    tenantId: string,
    conversationId: string,
    state: SalesState,
  ): Promise<void> {
    try {
      await this.infra.redis?.set(
        `wa:state:${tenantId}:${conversationId}`,
        JSON.stringify(state),
        'EX',
        Number(this.config.get('SALES_MEMORY_TTL_SECONDS', 1800)),
      );
    } catch {
      /* Database state was committed first. */
    }
  }
  async readState(
    tenantId: string,
    conversationId: string,
    persisted: SalesState,
  ): Promise<SalesState> {
    try {
      const hit = await this.infra.redis?.get(
        `wa:state:${tenantId}:${conversationId}`,
      );
      if (hit) {
        const state = JSON.parse(hit) as SalesState;
        if (
          state.version === 1 &&
          state.turns === persisted.turns &&
          JSON.stringify(state) === JSON.stringify(persisted)
        )
          return state;
      }
    } catch {
      /* Reconstruct from PostgreSQL. */
    }
    await this.cacheState(tenantId, conversationId, persisted);
    return persisted;
  }
}
