import { Injectable } from '@nestjs/common';
import type { MarketingAutomationEventType } from '@prisma/client';
import { leadTemperature } from '../agent-runtime/lead-scoring';
import { RecommendationsService } from '../conversion/recommendations.service';
import {
  CustomersService,
  inactiveCustomerCutoff,
  matchesSegment,
} from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { MarketingAudienceService } from './marketing-audience.service';
import { refreshDomainFacts } from './marketing-automation-live-facts';
import { MarketingControlsService } from './marketing-controls.service';

const reviewLimit = 20;
const day = 86_400_000;

@Injectable()
export class MarketingFollowUpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly controls: MarketingControlsService,
    private readonly audiences: MarketingAudienceService,
    private readonly customers: CustomersService,
    private readonly recommendations: RecommendationsService,
  ) {}

  async review(tenantId: string, channelId: string) {
    const { dispatch } = await this.controls.inspect(tenantId, channelId);
    const blocked = dispatch.blockers.some(
      (reason) =>
        reason !== 'DISPATCH_DISABLED' && reason !== 'WHATSAPP_DISABLED',
    );
    if (blocked)
      return { dispatch, blocked, carts: 0, items: [], product: null };

    const now = new Date();
    const since = new Date(now.getTime() - 30 * day);
    const [carts, scores, deliveries, profiles] = await Promise.all([
      this.recent(tenantId, 'CART_ABANDONED', since, now),
      this.recent(tenantId, 'LEAD_SCORE_UPDATED', since, now),
      this.recent(tenantId, 'ORDER_DELIVERED', since, now),
      this.customers.profiles(tenantId),
    ]);
    const abandoned = await Promise.all(
      carts.map(async ({ subjectKey }) => {
        if (
          !subjectKey.startsWith('cart:') &&
          !subjectKey.startsWith('anonymous-cart:')
        )
          return false;
        const facts = await refreshDomainFacts(
          this.prisma,
          tenantId,
          subjectKey,
          {},
          now,
        );
        return facts.cartStatus === 'ABANDONED';
      }),
    );

    const cutoff = inactiveCustomerCutoff(now);
    const inactive = new Set(
      profiles.filter(
        (profile) =>
          matchesSegment(profile, 'inactive', cutoff) &&
          profile.lastActivityAt <= cutoff &&
          !profile.pendingPayment,
      ),
    );
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        id: {
          in: deliveries.map((event) =>
            event.subjectKey.slice('order:'.length),
          ),
        },
        status: 'COMPLETED',
        events: { none: { refundedCents: { gt: 0 } } },
      },
      select: { id: true, code: true },
    });
    const delivered = new Map(orders.map((order) => [order.id, order]));
    const scored = new Set(scores.map((event) => event.subjectKey));
    const candidates = profiles.filter(
      (profile) =>
        profile.conversationId &&
        !profile.pendingPayment &&
        (scored.has(profile.key) ||
          delivered.has(profile.latestOrderId ?? '') ||
          inactive.has(profile)),
    );
    const ids = candidates.flatMap((profile) =>
      profile.conversationId ? [profile.conversationId] : [],
    );
    const eligible = await this.audiences.eligibleConversations(
      tenantId,
      ids,
      channelId,
    );
    const threads = await this.prisma.conversation.findMany({
      where: {
        tenantId,
        channelId,
        id: { in: [...eligible.keys()] },
        status: 'OPEN',
      },
      select: {
        id: true,
        markedAsSale: true,
        opportunity: { select: { tenantId: true, score: true } },
      },
    });
    const byId = new Map(threads.map((thread) => [thread.id, thread]));
    const items = [];
    const seen = new Set<string>();
    for (const profile of candidates.sort(
      (a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime(),
    )) {
      if (!profile.conversationId) continue;
      const thread = byId.get(profile.conversationId);
      const recipient = eligible.get(profile.conversationId);
      if (!thread || !recipient || seen.has(recipient)) continue;
      const conversationId = thread.id;
      const score =
        thread.opportunity?.tenantId === tenantId
          ? thread.opportunity.score
          : 0;
      const order =
        profile.latestOrderId && delivered.get(profile.latestOrderId);
      if (order) {
        items.push({
          kind: 'POST_SALE' as const,
          conversationId,
          orderId: order.id,
          code: order.code,
        });
      } else if (inactive.has(profile)) {
        items.push({
          kind: 'REACTIVATION' as const,
          conversationId,
          lastPurchase: profile.lastPaidOrderAt,
        });
      } else if (
        scored.has(profile.key) &&
        !profile.orderCount &&
        !thread.markedAsSale &&
        ['HOT', 'READY_TO_BUY'].includes(leadTemperature(score))
      ) {
        items.push({ kind: 'LEAD' as const, conversationId, score });
      } else {
        continue;
      }
      seen.add(recipient);
      if (items.length === reviewLimit) break;
    }
    const purchase = items.find((item) => item.kind === 'POST_SALE');
    const product = purchase
      ? await this.relatedProduct(tenantId, purchase.orderId)
      : null;
    return {
      dispatch,
      blocked,
      carts: abandoned.filter(Boolean).length,
      items,
      product,
    };
  }

  private recent(
    tenantId: string,
    type: MarketingAutomationEventType,
    since: Date,
    now: Date,
  ) {
    return this.prisma.marketingAutomationEvent.groupBy({
      by: ['subjectKey'],
      where: {
        tenantId,
        type,
        domainEvent: true,
        occurredAt: { gte: since, lte: now },
      },
      _max: { occurredAt: true },
      orderBy: [{ _max: { occurredAt: 'desc' } }, { subjectKey: 'asc' }],
      take: reviewLimit,
    });
  }

  private async relatedProduct(tenantId: string, orderId: string) {
    const lines = await this.prisma.orderItem.findMany({
      where: { orderId, order: { tenantId }, product: { tenantId } },
      select: { product: { select: { handle: true } } },
      take: 40,
      orderBy: { id: 'asc' },
    });
    const handles = lines.flatMap((line) =>
      line.product ? [line.product.handle] : [],
    );
    if (!handles.length) return null;
    const { items } = await this.recommendations.recommend(
      { tenantId, isPreview: false },
      { context: 'product', handles },
    );
    const product = items[0]?.product;
    if (!product) return null;
    return {
      orderId,
      name: product.name,
      currency: product.currency,
      priceCents: product.priceCents,
      priceVaries: product.priceVaries,
    };
  }
}
