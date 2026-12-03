import type { Prisma } from '@prisma/client';

export const bookableServiceWhere = {
  kind: 'SERVICE',
  status: 'ACTIVE',
  durationMinutes: { gt: 0 },
  variants: { none: {} },
  channelListings: { some: { channel: 'WHATSAPP', isPublished: true } },
} satisfies Prisma.ProductWhereInput;
