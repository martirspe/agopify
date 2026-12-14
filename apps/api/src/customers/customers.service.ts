import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const CUSTOMER_SEGMENTS = ['all', 'no_purchase', 'pending_payment', 'first_purchase', 'returning', 'inactive'] as const;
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

function matchesSegment(customer: ReturnType<typeof summarize>, segment: CustomerSegment, cutoff: Date) {
  switch (segment) {
    case 'no_purchase': return customer.paidOrderCount === 0;
    case 'pending_payment': return customer.pendingPayment;
    case 'first_purchase': return customer.paidOrderCount === 1;
    case 'returning': return customer.paidOrderCount >= 2;
    case 'inactive': return customer.lastPaidOrderAt !== null && customer.lastPaidOrderAt <= cutoff;
    case 'all': return true;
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

  async list(tenantId: string, query: CustomerListQuery) {
    const [threads, links, orders, manualCustomers] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where: { tenantId, channel: { tenantId } }, select: conversationSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.customerIdentityLink.findMany({
        where: this.verifiedLinks(tenantId), select: { whatsappId: true, instagramId: true },
      }),
      this.prisma.order.findMany({
        where: { tenantId, status: { not: 'DRAFT' } }, select: orderSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.manualCustomer.findMany({ where: { tenantId }, select: manualCustomerSelect }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const anchorByThread = new Map(threads.map(thread => [thread.id, thread.id]));
    for (const link of links) anchorByThread.set(link.instagramId, link.whatsappId);
    const groups = new Map<string, { threads: CustomerConversation[]; orders: CustomerOrder[] }>();
    for (const thread of threads) {
      const anchor = anchorByThread.get(thread.id)!;
      const group = groups.get(anchor) ?? { threads: [], orders: [] };
      group.threads.push(thread);
      groups.set(anchor, group);
    }
    const profiles: ReturnType<typeof summarize>[] = manualCustomers.map(manualSummary);
    for (const order of orders) {
      const anchor = order.conversationId && anchorByThread.get(order.conversationId);
      const group = anchor ? groups.get(anchor) : undefined;
      if (group) group.orders.push(order);
      else if (order.customerName || order.customerPhone || order.customerEmail) profiles.push(summarize([], [order]));
    }
    for (const group of groups.values()) profiles.push(summarize(group.threads, group.orders));

    const search = normalizeSearch(query.q ?? '');
    const tokens = search.split(/\s+/).filter(Boolean);
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const found = profiles.filter(profile => {
      const searchable = normalizeSearch([profile.name, ...profile.phones, ...profile.emails].join(' '));
      return tokens.every(token => searchable.includes(token) ||
        (/^\+?\d{3,}$/.test(token) && profile.phones.some(phone => phone.replace(/\D/g, '').includes(token.replace(/\D/g, ''))))) &&
        matchesSegment(profile, query.segment ?? 'all', cutoff) &&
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
        return { ...summarize([], [order]), conversations: [], orders: [this.orderSummary(order)] };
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

  private orderSummary(order: CustomerOrder) {
    const { id, code, status, totalCents, currency, createdAt } = order;
    return { id, code, status, totalCents, currency, createdAt };
  }
}
