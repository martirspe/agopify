import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { readSalesState, type SalesState } from './sales-state';
import { buyingSignals, commercialDimensions, DEFAULT_SIGNAL_POINTS, leadTemperature, LEAD_SCORING_VERSION, replayScore, ScoringPolicy } from './lead-scoring';

@Injectable()
export class LeadScoringService {
  constructor(private readonly prisma: PrismaService) {}

  private async policy(tx: Prisma.TransactionClient, tenantId: string): Promise<ScoringPolicy> {
    const stored = await tx.salesScoringPolicy.findUnique({ where: { tenantId } });
    return { weights: { ...DEFAULT_SIGNAL_POINTS, ...(stored?.weights as Partial<typeof DEFAULT_SIGNAL_POINTS> ?? {}) },
      windowDays: stored?.windowDays ?? 30, version: stored?.version ?? LEAD_SCORING_VERSION };
  }

  private async lock(tx: Prisma.TransactionClient, tenantId: string, conversationId: string): Promise<void> {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${conversationId}))`;
    const conversation = await tx.conversation.findFirst({ where: { id: conversationId, tenantId }, select: { id: true } });
    if (!conversation) throw new NotFoundException('Conversación no encontrada.');
  }

  private async recalculate(tx: Prisma.TransactionClient, tenantId: string, conversationId: string): Promise<void> {
    const opportunity = await tx.salesOpportunity.findFirst({ where: { tenantId, conversationId } });
    if (!opportunity) return;
    const events = await tx.leadScoreEvent.findMany({ where: { tenantId, opportunityId: opportunity.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const policy = await this.policy(tx, tenantId);
    const replayed = replayScore(events, policy);
    for (const item of replayed) {
      const original = events.find((event) => event.id === item.id)!;
      if (original.previousScore !== item.previousScore || original.score !== item.score || original.points !== item.points || original.projectionVersion !== policy.version || original.initialPoints === null) {
        await tx.leadScoreEvent.updateMany({ where: { id: item.id, tenantId, opportunityId: opportunity.id },
          data: { previousScore: item.previousScore, score: item.score, points: item.points,
            projectionVersion: policy.version, ...(original.initialPoints === null ? { initialPoints: original.points || item.points } : {}) } });
      }
    }
    const score = replayed.at(-1)?.score ?? 0;
    if (score !== opportunity.score || opportunity.scoringVersion !== policy.version) {
      await tx.salesOpportunity.updateMany({ where: { id: opportunity.id, tenantId, conversationId },
        data: { score, temperature: leadTemperature(score), scoringVersion: policy.version } });
    }
  }

  /** Called in the same transaction as the accepted turn. */
  async record(tx: Prisma.TransactionClient, tenantId: string, conversationId: string, messageId: string, state: SalesState, explicitPurchase = false, previous?: SalesState): Promise<void> {
    const prior = previous ? buyingSignals(previous) : [];
    const changedSelection = previous && (
      state.selectedProduct?.productId !== previous.selectedProduct?.productId ||
      state.selectedProduct?.variantId !== previous.selectedProduct?.variantId
    );
    const signals = buyingSignals(state, explicitPurchase).filter((signal) =>
      !prior.includes(signal) ||
      (signal === 'PRODUCT_SELECTED' && changedSelection) ||
      (signal === 'ORDER_CREATED' && state.orderId !== previous?.orderId) ||
      (signal === 'PRODUCT_INTEREST' && state.recommendedProductIds.some(
        (id) => !previous?.recommendedProductIds.includes(id),
      )),
    );
    if (!signals.length) return;
    await this.lock(tx, tenantId, conversationId);
    const opportunity = await tx.salesOpportunity.upsert({ where: { tenantId_conversationId: { tenantId, conversationId } },
      create: { tenantId, conversationId }, update: {} });
    const policy = await this.policy(tx, tenantId);
    let added = false;
    for (const signal of signals) {
      const existing = await tx.leadScoreEvent.findUnique({ where: { tenantId_messageId_signal: { tenantId, messageId, signal } }, select: { id: true } });
      if (existing) continue;
      await tx.leadScoreEvent.create({ data: { tenantId, conversationId, opportunityId: opportunity.id, messageId, signal,
        previousScore: 0, score: 0, points: 0, ruleVersion: policy.version } });
      added = true;
    }
    if (added) {
      await this.recalculate(tx, tenantId, conversationId);
      await tx.salesOpportunity.updateMany({ where: { id: opportunity.id, tenantId, conversationId }, data: { lastSignalAt: new Date() } });
    }
  }

  async get(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId },
      select: { salesState: true, agentEnabled: true, markedUnattended: true, status: true },
    });
    if (!conversation) throw new NotFoundException('Conversación no encontrada.');
    const opportunity = await this.prisma.salesOpportunity.findFirst({ where: { tenantId, conversationId },
      include: { events: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true, signal: true, source: true,
        reason: true, previousScore: true, score: true, points: true, inputPoints: true, ruleVersion: true,
        initialPoints: true, projectionVersion: true, createdAt: true } } } });
    if (!opportunity) return null;
    const state = readSalesState(conversation.salesState);
    const where = { tenantId, conversationId };
    const [policy, currentOrder, paidCount] = await Promise.all([
      this.policy(this.prisma, tenantId),
      this.prisma.order.findFirst({
        where: state.orderId ? { ...where, id: state.orderId } : where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { status: true },
      }),
      this.prisma.order.count({ where: { ...where, status: { in: ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'] } } }),
    ]);
    const asOf = new Date();
    const protectCheckout = currentOrder?.status === 'PENDING_PAYMENT';
    const current = replayScore(opportunity.events, policy, { asOf, protectCheckout });
    const currentScore = current.at(-1)?.score ?? 0;
    const comparisonAt = new Date(asOf.getTime() - 7 * 86_400_000);
    const comparisonEvents = opportunity.events.filter(event => event.createdAt <= comparisonAt);
    const comparisonScore = replayScore(comparisonEvents, policy, { asOf: comparisonAt, protectCheckout }).at(-1)?.score;
    const pointsById = new Map(current.map((event) => [event.id, event.points]));
    return {
      ...opportunity,
      currentScore,
      sevenDayScoreChange: comparisonScore === undefined ? null : currentScore - comparisonScore,
      currentTemperature: leadTemperature(currentScore),
      asOf,
      windowDays: policy.windowDays,
      protectCheckout,
      nextBestAction: ['WON', 'LOST'].includes(state.stage) ? null : state.nextBestAction,
      handoffReason: state.stage === 'HUMAN_HANDOFF' ? state.handoffReason ?? null : null,
      dimensions: commercialDimensions(state, conversation, { paidCount, currentStatus: currentOrder?.status }),
      events: opportunity.events.map(({ inputPoints: _inputPoints, ...event }) => ({
        ...event, currentPoints: pointsById.get(event.id) ?? 0,
      })),
    };
  }

  async correct(tenantId: string, conversationId: string, actorUserId: string, points: number, reason: string, correctionId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, tenantId, conversationId);
      const opportunity = await tx.salesOpportunity.upsert({ where: { tenantId_conversationId: { tenantId, conversationId } },
        create: { tenantId, conversationId }, update: {} });
      const policy = await this.policy(tx, tenantId);
      const existing = await tx.leadScoreEvent.findUnique({ where: { tenantId_messageId_signal: { tenantId, messageId: correctionId, signal: 'MANUAL_CORRECTION' } },
        select: { conversationId: true, inputPoints: true, reason: true, actorUserId: true } });
      if (existing) {
        if (existing.conversationId !== conversationId || existing.inputPoints !== points || existing.reason !== reason || existing.actorUserId !== actorUserId)
          throw new ConflictException('La clave de corrección ya se usó con otros datos.');
        return;
      }
      await tx.leadScoreEvent.create({ data: { tenantId, conversationId, opportunityId: opportunity.id, messageId: correctionId,
        signal: 'MANUAL_CORRECTION', source: 'MANUAL', reason, actorUserId, points: 0, inputPoints: points,
        previousScore: 0, score: 0, ruleVersion: policy.version } });
      await this.recalculate(tx, tenantId, conversationId);
    }, { timeout: 120_000 });
    return this.get(tenantId, conversationId);
  }

  async configure(tenantId: string, weights: Record<string, number>, windowDays: number) {
    const policy = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${tenantId}), 7711)`;
      const current = await tx.salesScoringPolicy.findUnique({ where: { tenantId } });
      const currentWeights = (current?.weights ?? DEFAULT_SIGNAL_POINTS) as Record<string, number>;
      if ((current?.windowDays ?? 30) === windowDays &&
          Object.keys(DEFAULT_SIGNAL_POINTS).every((signal) => currentWeights[signal] === weights[signal])) {
        return current ?? { weights: DEFAULT_SIGNAL_POINTS, windowDays: 30, version: LEAD_SCORING_VERSION };
      }
      const next = await tx.salesScoringPolicy.upsert({ where: { tenantId },
        create: { tenantId, weights, windowDays, version: LEAD_SCORING_VERSION + 1 },
        update: { weights, windowDays, version: { increment: 1 } } });
      const opportunities = await tx.salesOpportunity.findMany({ where: { tenantId }, select: { conversationId: true } });
      for (const opportunity of opportunities) {
        await this.lock(tx, tenantId, opportunity.conversationId);
        await this.recalculate(tx, tenantId, opportunity.conversationId);
      }
      return next;
    }, { timeout: 120_000 });
    return { weights: policy.weights, windowDays: policy.windowDays, version: policy.version };
  }

  async getPolicy(tenantId: string) {
    return this.policy(this.prisma, tenantId);
  }
}
