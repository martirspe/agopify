import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { SalesState } from './sales-state';
import { buyingSignals, leadTemperature, LEAD_SCORING_VERSION, signalPoints } from './lead-scoring';

@Injectable()
export class LeadScoringService {
  /** Called under the conversation lock, in the same transaction as the accepted turn. */
  async record(tx: Prisma.TransactionClient, tenantId: string, conversationId: string, messageId: string, state: SalesState, explicitPurchase = false): Promise<void> {
    const signals = buyingSignals(state, explicitPurchase);
    if (!signals.length) return;
    const conversation = await tx.conversation.findFirst({
      where: { id: conversationId, tenantId }, select: { id: true },
    });
    if (!conversation) throw new Error('LEAD_SCORING_CONVERSATION_NOT_FOUND');
    const opportunity = await tx.salesOpportunity.upsert({
      where: { tenantId_conversationId: { tenantId, conversationId } },
      create: { tenantId, conversationId },
      update: {},
    });
    let score = opportunity.score;
    let changed = false;
    for (const signal of signals) {
      const replay = await tx.leadScoreEvent.findUnique({
        where: { tenantId_messageId_signal: { tenantId, messageId, signal } },
        select: { id: true },
      });
      if (replay) continue;
      const prior = await tx.leadScoreEvent.findFirst({
        where: { tenantId, opportunityId: opportunity.id, signal },
        select: { id: true },
      });
      if (prior) continue;
      const points = signalPoints(signal);
      const next = Math.min(100, Math.max(0, score + points));
      await tx.leadScoreEvent.create({
        data: { tenantId, conversationId, opportunityId: opportunity.id, messageId, signal,
          previousScore: score, score: next, points: next - score, ruleVersion: LEAD_SCORING_VERSION },
      });
      score = next;
      changed = true;
    }
    if (changed) await tx.salesOpportunity.updateMany({
      where: { id: opportunity.id, tenantId, conversationId },
      data: { score, temperature: leadTemperature(score), scoringVersion: LEAD_SCORING_VERSION, lastSignalAt: new Date() },
    });
  }
}
