import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const CUSTOMER_SEGMENTS = ['all', 'no_purchase', 'pending_payment', 'first_purchase', 'returning', 'inactive', 'duplicates'] as const;
export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];
export const CUSTOMER_CHANNELS = ['WHATSAPP', 'INSTAGRAM', 'TIKTOK_LIVE', 'WEB', 'MANUAL'] as const;
export const CUSTOMER_SORTS = ['name', 'activity', 'orders'] as const;
type CustomerSort = (typeof CUSTOMER_SORTS)[number];
export interface CustomerListQuery {
  q?: string;
  segment?: CustomerSegment;
  channel?: (typeof CUSTOMER_CHANNELS)[number];
  sort?: CustomerSort;
  direction?: 'asc' | 'desc';
  page: number;
}

const pageSize = 25;
const profileBatchSize = 250;

async function* profileRows<T>(fetch: (last?: T) => Promise<T[]>) {
  let last: T | undefined;
  while (true) {
    const rows = await fetch(last);
    yield* rows;
    if (rows.length < profileBatchSize) return;
    last = rows.at(-1);
  }
}
const paidStatuses = new Set<OrderStatus>(['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED']);
const conversationSelect = {
  id: true, contactName: true, contactPhone: true, createdAt: true, lastInboundAt: true,
  channel: { select: { type: true } },
} satisfies Prisma.ConversationSelect;
const orderSelect = {
  id: true, conversationId: true, customerName: true, customerPhone: true, customerEmail: true,
  channel: true, status: true, code: true, totalCents: true, currency: true, createdAt: true,
} satisfies Prisma.OrderSelect;
type CustomerConversation = Prisma.ConversationGetPayload<{ select: typeof conversationSelect }>;
type CustomerOrder = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;
export const ORDER_LINK_DECISIONS = ['LINKED', 'DISMISSED', 'REVOKED'] as const;
type OrderLinkDecision = (typeof ORDER_LINK_DECISIONS)[number];
const orderLinkSelect = { firstOrderId: true, secondOrderId: true, decision: true } as const;
type OrderLink = Prisma.CustomerOrderLinkGetPayload<{ select: typeof orderLinkSelect }>;
const webOrderWhere = { channel: 'WEB', conversationId: null, status: { not: 'DRAFT' } } satisfies Prisma.OrderWhereInput;

function contactKeys(order: CustomerOrder) {
  const phone = order.customerPhone?.replace(/\D/g, '');
  const email = order.customerEmail?.trim().toLowerCase();
  return [
    ...(phone && phone.length >= 8 ? [`phone:${phone}`] : []),
    ...(email ? [`email:${email}`] : []),
  ];
}

function webOrderProfiles(orders: CustomerOrder[], links: OrderLink[]) {
  const byId = new Map(orders.map(order => [order.id, order]));
  const byContact = new Map<string, CustomerOrder[]>();
  const neighbors = new Map<string, string[]>();
  const decisions = new Map(links.map(link => [JSON.stringify([link.firstOrderId, link.secondOrderId]), link.decision]));
  for (const order of orders) {
    for (const key of contactKeys(order)) {
      const matches = byContact.get(key) ?? [];
      matches.push(order);
      byContact.set(key, matches);
    }
  }
  for (const link of links) {
    if (link.decision !== 'LINKED' || !byId.has(link.firstOrderId) || !byId.has(link.secondOrderId)) continue;
    for (const [id, peer] of [[link.firstOrderId, link.secondOrderId], [link.secondOrderId, link.firstOrderId]]) {
      const adjacent = neighbors.get(id) ?? [];
      adjacent.push(peer);
      neighbors.set(id, adjacent);
    }
  }
  const groups = new Map<string, CustomerOrder[]>();
  for (const order of orders) {
    if (groups.has(order.id)) continue;
    const group = [order];
    groups.set(order.id, group);
    for (const member of group) {
      for (const peer of neighbors.get(member.id) ?? []) {
        if (groups.has(peer)) continue;
        groups.set(peer, group);
        group.push(byId.get(peer)!);
      }
    }
    group.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
  }
  function* candidates(group: CustomerOrder[]) {
    const seen = new Set<CustomerOrder[]>();
    for (const order of group) {
      const keys = contactKeys(order);
      for (const key of keys) {
        for (const match of byContact.get(key) ?? []) {
          const other = groups.get(match.id)!;
          if (other === group || seen.has(other)) continue;
          const decision = decisions.get(JSON.stringify([order.id, match.id].sort()));
          if (decision === 'DISMISSED' || decision === 'REVOKED') continue;
          seen.add(other);
          yield { order, match, other, evidence: contactKeys(match).filter(value => keys.includes(value)).map(value => value.startsWith('phone:') ? 'phone' : 'email') };
        }
      }
    }
  }
  return { groups, candidates };
}
const manualCustomerSelect = { id: true, name: true, phone: true, email: true, createdAt: true } satisfies Prisma.ManualCustomerSelect;

function manualSummary(customer: Prisma.ManualCustomerGetPayload<{ select: typeof manualCustomerSelect }>) {
  return {
    key: `manual-${customer.id}`,
    name: customer.name,
    phones: customer.phone ? [customer.phone] : [],
    emails: customer.email ? [customer.email] : [],
    channels: ['MANUAL' as const],
    lastActivityAt: customer.createdAt,
    conversationId: null,
    latestOrderId: null,
    orderCount: 0,
    paidOrderCount: 0,
    pendingPayment: false,
    lastPaidOrderAt: null,
    totals: [],
  };
}

function summarize(conversations: CustomerConversation[], orders: CustomerOrder[]) {
  const paid = orders.filter(order => paidStatuses.has(order.status));
  const totals = new Map<string, number>();
  for (const order of paid) {
    totals.set(order.currency, (totals.get(order.currency) ?? 0) + order.totalCents);
  }
  const anchor = conversations.at(0);
  return {
    key: anchor ? `conversation-${anchor.id}` : `order-${orders[0].id}`,
    conversationId: anchor?.id ?? null,
    latestOrderId: orders.at(0)?.id ?? null,
    name: conversations.find(thread => thread.contactName)?.contactName ?? orders.find(order => order.customerName)?.customerName ?? null,
    phones: [...new Set([...conversations.map(thread => thread.contactPhone), ...orders.map(order => order.customerPhone)].filter(Boolean))] as string[],
    emails: [...new Set(orders.map(order => order.customerEmail).filter(Boolean))] as string[],
    channels: [...new Set([...conversations.map(thread => thread.channel.type), ...orders.map(order => order.channel)])],
    lastActivityAt: [...conversations.map(thread => thread.lastInboundAt ?? thread.createdAt), ...orders.map(order => order.createdAt)]
      .reduce((latest, timestamp) => timestamp > latest ? timestamp : latest),
    orderCount: orders.length,
    paidOrderCount: paid.length,
    pendingPayment: orders.some(order => order.status === 'PENDING_PAYMENT'),
    lastPaidOrderAt: paid.at(0)?.createdAt ?? null,
    totals: [...totals].map(([currency, totalCents]) => ({ currency, totalCents })),
  };
}

export function inactiveCustomerCutoff(now: Date) {
  return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
}

export function matchesSegment(customer: ReturnType<typeof summarize>, segment: CustomerSegment, cutoff: Date) {
  switch (segment) {
    case 'no_purchase': return customer.paidOrderCount === 0;
    case 'pending_payment': return customer.pendingPayment;
    case 'first_purchase': return customer.paidOrderCount === 1;
    case 'returning': return customer.paidOrderCount >= 2;
    case 'inactive': return customer.lastPaidOrderAt !== null && customer.lastPaidOrderAt <= cutoff;
    case 'all': return true;
    case 'duplicates': return false;
  }
}

function normalizeSearch(value: string) {
  return value.trim().toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, input: { name: string; phone?: string; email?: string }) {
    const customer = await this.prisma.manualCustomer.create({
      data: { tenantId, name: input.name, phone: input.phone ?? null, email: input.email ?? null },
      select: manualCustomerSelect,
    });
    return manualSummary(customer);
  }

  private verifiedLinks(tenantId: string): Prisma.CustomerIdentityLinkWhereInput {
    return {
      tenantId, revokedAt: null, whatsappConfirmedAt: { not: null }, instagramConfirmedAt: { not: null },
      whatsapp: { tenantId, channel: { tenantId, type: 'WHATSAPP' } },
      instagram: { tenantId, channel: { tenantId, type: 'INSTAGRAM' } },
    };
  }

  async profiles(tenantId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const links = profileRows<{
          id: string;
          whatsappId: string;
          instagramId: string;
        }>((last) =>
          tx.customerIdentityLink.findMany({
            where: this.verifiedLinks(tenantId),
            select: { id: true, whatsappId: true, instagramId: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: profileBatchSize,
            ...(last && { cursor: { id: last.id }, skip: 1 }),
          }),
        );
        const anchors = new Map<string, string>();
        for await (const link of links)
          anchors.set(link.instagramId, link.whatsappId);
        const threads = profileRows<CustomerConversation>((last) =>
          tx.conversation.findMany({
            where: { tenantId, channel: { tenantId } },
            select: conversationSelect,
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: profileBatchSize,
            ...(last && { cursor: { id: last.id }, skip: 1 }),
          }),
        );
        const orders = profileRows<CustomerOrder>(
          (last) =>
            tx.$queryRaw<CustomerOrder[]>`
            SELECT "id", "conversationId", "customerName", "customerPhone",
                   "customerEmail", "channel"::text, "status"::text,
                   "code", "totalCents", "currency", "createdAt"
            FROM "Order"
            WHERE "tenantId" = ${tenantId} AND "status" <> 'DRAFT'
            ${
              last
                ? Prisma.sql`AND ("createdAt", "id") < (${last.createdAt.toISOString()}::timestamp, ${last.id})`
                : Prisma.empty
            }
            ORDER BY "createdAt" DESC, "id" DESC
            LIMIT ${profileBatchSize}
          `,
        );
        const manual = profileRows<
          Prisma.ManualCustomerGetPayload<{
            select: typeof manualCustomerSelect;
          }>
        >((last) =>
          tx.manualCustomer.findMany({
            where: { tenantId },
            select: manualCustomerSelect,
            orderBy: { id: 'asc' },
            take: profileBatchSize,
            ...(last && { cursor: { id: last.id }, skip: 1 }),
          }),
        );
        const webLinks = profileRows<OrderLink>((last) =>
          tx.customerOrderLink.findMany({
            where: { tenantId },
            select: orderLinkSelect,
            orderBy: [{ firstOrderId: 'asc' }, { secondOrderId: 'asc' }],
            take: profileBatchSize,
            ...(last && {
              cursor: {
                tenantId_firstOrderId_secondOrderId: {
                  tenantId,
                  firstOrderId: last.firstOrderId,
                  secondOrderId: last.secondOrderId,
                },
              },
              skip: 1,
            }),
          }),
        );
        const groups = new Map<
          string,
          { threads: CustomerConversation[]; orders: CustomerOrder[] }
        >();
        for await (const thread of threads) {
          const anchor = anchors.get(thread.id) ?? thread.id;
          const group = groups.get(anchor) ?? { threads: [], orders: [] };
          group.threads.push(thread);
          groups.set(anchor, group);
        }
        const profiles: Array<
          ReturnType<typeof summarize> & { possibleDuplicate?: boolean }
        > = [];
        for await (const customer of manual)
          profiles.push(manualSummary(customer));
        const standaloneWebOrders: CustomerOrder[] = [];
        for await (const order of orders) {
          const anchor =
            order.conversationId &&
            (anchors.get(order.conversationId) ?? order.conversationId);
          const group = anchor ? groups.get(anchor) : undefined;
          if (group) group.orders.push(order);
          else if (
            order.customerName ||
            order.customerPhone ||
            order.customerEmail
          ) {
            if (order.channel === 'WEB' && !order.conversationId)
              standaloneWebOrders.push(order);
            else profiles.push(summarize([], [order]));
          }
        }
        const decisions: OrderLink[] = [];
        if (standaloneWebOrders.length)
          for await (const link of webLinks) decisions.push(link);
        const web = webOrderProfiles(standaloneWebOrders, decisions);
        for (const group of new Set(web.groups.values())) {
          profiles.push({
            ...summarize([], group),
            possibleDuplicate: !web.candidates(group).next().done,
          });
        }
        for (const group of groups.values())
          profiles.push(summarize(group.threads, group.orders));
        return profiles;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30000,
      },
    );
  }

  async list(tenantId: string, query: CustomerListQuery) {
    const profiles = await this.profiles(tenantId);
    const search = normalizeSearch(query.q ?? '');
    const tokens = search.split(/\s+/).filter(Boolean);
    const cutoff = inactiveCustomerCutoff(new Date());
    const found = profiles.filter(profile => {
      const searchable = normalizeSearch([profile.name, ...profile.phones, ...profile.emails].join(' '));
      return tokens.every(token => searchable.includes(token) ||
        (/^\+?\d{3,}$/.test(token) && profile.phones.some(phone => phone.replace(/\D/g, '').includes(token.replace(/\D/g, ''))))) &&
        (query.segment === 'duplicates' ? profile.possibleDuplicate : matchesSegment(profile, query.segment ?? 'all', cutoff)) &&
        (!query.channel || profile.channels.includes(query.channel));
    });
    const direction = query.direction === 'asc' ? 1 : -1;
    found.sort((a, b) => {
      let comparison: number;
      switch (query.sort) {
        case 'name':
          comparison = (a.name ?? '').localeCompare(b.name ?? '', 'es', { sensitivity: 'base' });
          break;
        case 'orders':
          comparison = a.orderCount - b.orderCount;
          break;
        default:
          comparison = a.lastActivityAt.getTime() - b.lastActivityAt.getTime();
      }
      return direction * comparison || a.key.localeCompare(b.key);
    });
    const page = Math.min(query.page, Math.max(1, Math.ceil(found.length / pageSize)));
    return { items: found.slice((page - 1) * pageSize, page * pageSize), total: found.length, page, pageSize };
  }

  async get(tenantId: string, key: string) {
    const reference = /^(conversation|order|manual)-([a-zA-Z\d_-]{1,64})$/.exec(key);
    if (!reference) throw new NotFoundException('Cliente no encontrado.');
    const [, source, id] = reference;
    if (source === 'manual') {
      const customer = await this.prisma.manualCustomer.findFirst({ where: { id, tenantId }, select: manualCustomerSelect });
      if (!customer) throw new NotFoundException('Cliente no encontrado.');
      return { ...manualSummary(customer), conversations: [], orders: [] };
    }
    return this.prisma.$transaction(async tx => {
      const order = source === 'order' ? await tx.order.findFirst({
        where: { id, tenantId, status: { not: 'DRAFT' } }, select: orderSelect,
      }) : null;
      if (source === 'order' && !order) throw new NotFoundException('Cliente no encontrado.');
      const threadId = source === 'conversation' ? id : order?.conversationId;
      const thread = threadId ? await tx.conversation.findFirst({
        where: { id: threadId, tenantId, channel: { tenantId } }, select: conversationSelect,
      }) : null;
      if (!thread) {
        if (!order || !(order.customerName || order.customerPhone || order.customerEmail)) {
          throw new NotFoundException('Cliente no encontrado.');
        }
        if (order.channel !== 'WEB' || order.conversationId) {
          return { ...summarize([], [order]), conversations: [], orders: [this.orderSummary(order)] };
        }
        const [webOrders, links] = await Promise.all([
          tx.order.findMany({ where: { tenantId, ...webOrderWhere }, select: orderSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
          tx.customerOrderLink.findMany({ where: { tenantId }, select: orderLinkSelect }),
        ]);
        const web = webOrderProfiles(webOrders, links);
        const group = web.groups.get(order.id)!;
        const groupIds = new Set(group.map(member => member.id));
        const candidates = [];
        for (const { order: source, match, other, evidence } of web.candidates(group)) {
          candidates.push({ source: this.orderSummary(source), match: this.orderSummary(match),
            profile: summarize([], other), evidence });
          if (candidates.length === pageSize) break;
        }
        return {
          ...summarize([], group), conversations: [], orders: group.slice(0, 25).map(item => this.orderSummary(item)),
          duplicateReview: {
            candidates,
            links: links.filter(link => link.decision === 'LINKED' && groupIds.has(link.firstOrderId) && groupIds.has(link.secondOrderId))
              .map(link => ({
                source: this.orderSummary(group.find(item => item.id === link.firstOrderId)!),
                match: this.orderSummary(group.find(item => item.id === link.secondOrderId)!),
              })),
          },
        };
      }

      const link = await tx.customerIdentityLink.findFirst({
        where: { ...this.verifiedLinks(tenantId), OR: [{ whatsappId: thread.id }, { instagramId: thread.id }] },
        select: { whatsappId: true, instagramId: true },
      });
      const conversations = link ? await tx.conversation.findMany({
        where: { tenantId, id: { in: [link.whatsappId, link.instagramId] }, channel: { tenantId } },
        select: conversationSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }) : [thread];
      const orders = await tx.order.findMany({
        where: { tenantId, status: { not: 'DRAFT' }, conversationId: { in: conversations.map(item => item.id) } },
        select: orderSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return {
        ...summarize(conversations, orders),
        conversations: conversations.map(item => ({ id: item.id, channel: item.channel.type, lastInboundAt: item.lastInboundAt })),
        orders: orders.slice(0, 25).map(item => this.orderSummary(item)),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async decideOrderLink(tenantId: string, userId: string, orderIds: [string, string], decision: OrderLinkDecision) {
    const [firstOrderId, secondOrderId] = [...orderIds].sort();
    if (firstOrderId === secondOrderId) throw new BadRequestException('Selecciona dos pedidos distintos.');
    await this.prisma.$transaction(async tx => {
      const orders = await tx.order.findMany({
        where: { tenantId, ...webOrderWhere, id: { in: orderIds } }, select: orderSelect,
      });
      if (orders.length !== 2) throw new NotFoundException('Pedidos no encontrados.');
      const key = { tenantId, firstOrderId, secondOrderId };
      if (decision === 'REVOKED') {
        await tx.customerOrderLink.updateMany({
          where: { ...key, decision: 'LINKED' }, data: { decision, decidedBy: userId, decidedAt: new Date() },
        });
        return;
      }
      if (!contactKeys(orders[0]).some(value => contactKeys(orders[1]).includes(value))) {
        throw new BadRequestException('Los pedidos ya no tienen datos de contacto en común.');
      }
      const data = { decision, decidedBy: userId, decidedAt: new Date() };
      if (decision === 'DISMISSED') {
        await tx.customerOrderLink.createMany({ data: [{ ...key, ...data }], skipDuplicates: true });
        await tx.customerOrderLink.updateMany({ where: { ...key, decision: { not: 'LINKED' } }, data });
        return;
      }
      await tx.customerOrderLink.upsert({
        where: { tenantId_firstOrderId_secondOrderId: key },
        create: { ...key, ...data },
        update: data,
      });
    });
    return { updated: true };
  }

  private orderSummary(order: CustomerOrder) {
    const { id, code, status, totalCents, currency, createdAt } = order;
    return { id, code, status, totalCents, currency, createdAt };
  }
}
