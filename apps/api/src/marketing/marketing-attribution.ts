import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';

export const attributionDays = 7;

// Payment events survive changes to the order's current payment state.
export const refundAmount = Prisma.sql`LEAST(o."totalCents", COALESCE((
  SELECT max(CASE WHEN e.status = 'refunded' THEN o."totalCents" ELSE e."refundedCents" END)
  FROM "PaymentEvent" e WHERE e."orderId" = o.id AND e.status IN ('refunded', 'partially_refunded')
), 0))`;

export function referenceHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function newReference() {
  const token = randomBytes(24).toString('base64url');
  const createdAt = new Date();
  return {
    token,
    tokenHash: referenceHash(token),
    createdAt,
    expiresAt: new Date(createdAt.getTime() + attributionDays * 86400000),
  };
}

// The checkout transaction owns the order and its attribution together.
export async function attributeCheckout(
  tx: Prisma.TransactionClient,
  order: { id: string; tenantId: string; createdAt: Date },
  token?: string,
  contacts: { token: string; observedAt: number }[] = [],
) {
  const { tenantId, createdAt } = order;
  const directHash = token && referenceHash(token);
  const visits = contacts.map((contact) => ({
    hash: referenceHash(contact.token),
    observedAt: new Date(contact.observedAt),
  }));
  const references = await tx.marketingReference.findMany({
    where: {
      tenantId,
      tokenHash: {
        in: [
          ...visits.map((visit) => visit.hash),
          ...(directHash ? [directHash] : []),
        ],
      },
      createdAt: { lte: createdAt },
      expiresAt: { gt: createdAt },
    },
  });
  const byHash = new Map(
    references.map((reference) => [reference.tokenHash, reference]),
  );
  const eligible = visits
    .flatMap(({ hash, observedAt }) => {
      const reference = byHash.get(hash);
      return reference &&
        observedAt >= reference.createdAt &&
        observedAt <= createdAt
        ? [{ id: reference.id, observedAt }]
        : [];
    })
    .sort(
      (a, b) =>
        a.observedAt.getTime() - b.observedAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  const directId =
    (directHash && byHash.get(directHash)?.id) || eligible.at(-1)?.id;
  if (!directId) return;
  await tx.marketingOrderAttribution.create({
    data: { tenantId, orderId: order.id, referenceId: directId },
  });
  if (eligible.length) {
    await tx.$executeRaw`
      INSERT INTO "MarketingOrderContact" ("orderId", "tenantId", "referenceId", "observedAt")
      VALUES ${Prisma.join(eligible.map((visit) => Prisma.sql`(${order.id}, ${tenantId}, ${visit.id}, ${visit.observedAt})`))}
      ON CONFLICT DO NOTHING
    `;
  }
}
