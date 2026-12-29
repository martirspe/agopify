import type { Prisma } from '@prisma/client';
import type { Facts } from './marketing-automation-conditions';

const orderStatuses = {
  DRAFT: 'CREATED',
  PENDING_PAYMENT: 'CREATED',
  PAID: 'PAID',
  FULFILLING: 'PAID',
  SHIPPED: 'SHIPPED',
  COMPLETED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;

export async function refreshDomainFacts(
  tx: Prisma.TransactionClient,
  tenantId: string,
  subjectKey: string,
  snapshot: Facts,
  now: Date,
): Promise<Facts> {
  const facts = { ...snapshot };
  const separator = subjectKey.indexOf(':');
  const kind = subjectKey.slice(0, separator);
  const id = subjectKey.slice(separator + 1);

  switch (kind) {
    case 'segment': {
      const [audienceId, customerKey] = id.split(':');
      const latest = await tx.marketingAudienceSnapshot.findFirst({
        where: { tenantId, audienceId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { customerKeys: true },
      });
      delete facts.inSegment;
      if (latest) facts.inSegment = latest.customerKeys.includes(customerKey);
      break;
    }
    case 'order': {
      delete facts.orderStatus;
      const order = await tx.order.findFirst({
        where: { tenantId, id },
        select: { status: true },
      });
      if (order) facts.orderStatus = orderStatuses[order.status];
      break;
    }
    case 'product': {
      const [row] = await tx.$queryRaw<{ available: boolean }[]>`
        SELECT marketing_product_available(${tenantId}, ${id}) AS available
      `;
      facts.productAvailable = row.available;
      break;
    }
    case 'cart': {
      delete facts.cartStatus;
      const cart = await tx.recoveryCart.findFirst({
        where: { tenantId, id, revokedAt: null, expiresAt: { gt: now } },
        select: { orderId: true, lastActivityAt: true },
      });
      if (cart?.orderId) facts.cartStatus = 'CONVERTED';
      else if (cart) {
        const settings = await tx.conversionSettings.findUnique({
          where: { tenantId },
          select: { recoveryEnabled: true, delaysMinutes: true },
        });
        const delay = settings?.delaysMinutes[0];
        if (settings?.recoveryEnabled && delay !== undefined) {
          facts.cartStatus =
            cart.lastActivityAt.getTime() + delay * 60_000 <= now.getTime()
              ? 'ABANDONED'
              : 'ACTIVE';
        }
      }
      break;
    }
    case 'anonymous-cart': {
      delete facts.cartStatus;
      const cart = await tx.anonymousMarketingCart.findFirst({
        where: { tenantId, id, active: true, expiresAt: { gt: now } },
        select: { abandonAt: true },
      });
      if (cart)
        facts.cartStatus =
          cart.abandonAt && cart.abandonAt > now ? 'ACTIVE' : 'ABANDONED';
      break;
    }
    default: {
      if (
        !subjectKey.startsWith('conversation-') ||
        facts.leadScore === undefined
      )
        break;
      delete facts.leadScore;
      const opportunity = await tx.salesOpportunity.findFirst({
        where: {
          tenantId,
          conversationId: subjectKey.slice('conversation-'.length),
          conversation: { tenantId, channel: { tenantId } },
        },
        select: { score: true },
      });
      if (opportunity && opportunity.score >= 0 && opportunity.score <= 100) {
        facts.leadScore = opportunity.score;
      }
    }
  }
  return facts;
}
