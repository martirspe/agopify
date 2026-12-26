import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  it('suggests matching web purchases and only aggregates confirmed links', async () => {
    const createdAt = new Date('2026-12-01T00:00:00Z');
    const order = (id: string, customerEmail: string | null) => ({
      id, customerEmail, conversationId: null, currency: 'PEN', status: 'PAID', channel: 'WEB',
      createdAt, totalCents: 1500, customerName: 'Mismo nombre', customerPhone: null,
    });
    const filler = Array.from({ length: 249 }, (_, index) => ({ ...order('filler-' + index, null), customerName: null }));
    const firstBatch = [order('b', 'email@example.test'), ...filler];
    const secondBatch = [order('a', 'EMAIL@example.test'), order('c', null)];
    const decisions = jest.fn().mockResolvedValue([]);
    const prisma = {
      manualCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      conversation: { findMany: jest.fn().mockResolvedValue([]) },
      customerIdentityLink: { findMany: jest.fn().mockResolvedValue([]) },
      customerOrderLink: { findMany: decisions },
      $queryRaw: jest.fn(
        (
          _query: TemplateStringsArray,
          _tenant: string,
          boundary: Prisma.Sql,
          limit: number,
        ) =>
          Promise.resolve(
            boundary.values.length ? secondBatch : firstBatch.slice(0, limit),
          ),
      ),
      $transaction: jest.fn((action: (client: unknown) => unknown) => action(prisma)),
    };
    const service = new CustomersService(prisma as unknown as PrismaService);
    const links = [{ firstOrderId: 'a', secondOrderId: 'b', decision: 'LINKED' }];
    const suggested = await service.list('tenant', { page: 1, segment: 'duplicates' });
    expect(suggested.items.map(item => item.key)).toEqual(['order-a', 'order-b']);
    const [, tenant, boundary, limit] = prisma.$queryRaw.mock.calls[1];
    expect(tenant).toBe('tenant');
    expect(boundary.values).toEqual([createdAt.toISOString(), 'filler-248']);
    expect(limit).toBe(250);
    expect((await service.list('tenant', { page: 1 })).total).toBe(3);
    decisions.mockResolvedValue(links);
    const confirmed = await service.list('tenant', { page: 1, segment: 'returning' });
    expect(confirmed.items).toEqual([expect.objectContaining({ orderCount: 2, paidOrderCount: 2 })]);
    expect((await service.list('tenant', { page: 1, segment: 'duplicates' })).total).toBe(0);
    decisions.mockResolvedValue([{ ...links[0], decision: 'REVOKED' }]);
    expect((await service.list('tenant', { page: 1 })).total).toBe(3);
    expect((await service.list('tenant', { page: 1, segment: 'duplicates' })).total).toBe(0);
  });

  it('requires two eligible orders from the same tenant before saving a decision', async () => {
    const tx = {
      order: { findMany: jest.fn().mockResolvedValue([{ id: 'a' }]) },
      customerOrderLink: { upsert: jest.fn() },
    };
    const prisma = { $transaction: (action: (client: typeof tx) => unknown) => action(tx) };
    const service = new CustomersService(prisma as unknown as PrismaService);
    await expect(service.decideOrderLink('tenant', 'operator', ['a', 'b'], 'LINKED')).rejects.toThrow('Pedidos no encontrados.');
    expect(tx.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: 'tenant', channel: 'WEB', conversationId: null }),
    }));
    expect(tx.customerOrderLink.upsert).not.toHaveBeenCalled();
  });

  it('creates manual customers for the current tenant and scopes access to the new profile', async () => {
    const customer = { id: 'profile', name: 'Cliente de prueba', phone: null, email: null, createdAt: new Date() };
    const prisma = { manualCustomer: {
      create: jest.fn().mockResolvedValue(customer),
      findFirst: jest.fn().mockResolvedValueOnce(customer).mockResolvedValueOnce(null),
    } };
    const service = new CustomersService(prisma as unknown as PrismaService);
    const created = await service.create('tenant-a', { name: customer.name });
    expect(created.key).toBe('manual-profile');
    expect(prisma.manualCustomer.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { tenantId: 'tenant-a', name: customer.name, phone: null, email: null },
    }));
    await expect(service.get('tenant-a', created.key)).resolves.toMatchObject({ key: created.key, orders: [], conversations: [] });
    await expect(service.get('tenant-b', created.key)).rejects.toThrow('Cliente no encontrado.');
    expect(prisma.manualCustomer.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: 'profile', tenantId: 'tenant-b' },
    }));
  });

  it('combines verified channels, keeps unlinked purchases separate and filters by paid orders', async () => {
    const createdAt = new Date('2026-12-01T00:00:00Z');
    const thread = (id: string, type: string) => ({
      id, channel: { type }, contactName: 'Cliente de prueba', contactPhone: null, createdAt, lastInboundAt: null,
    });
    const order = (id: string, conversationId: string | null, currency: string) => ({
      id, conversationId, currency, status: 'PAID', channel: 'WEB', createdAt,
      totalCents: 1500, customerName: 'Cliente de prueba', customerPhone: null, customerEmail: null,
    });
    const prisma = {
      manualCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      conversation: { findMany: jest.fn().mockResolvedValue([thread('wa', 'WHATSAPP'), thread('ig', 'INSTAGRAM')]) },
      customerIdentityLink: { findMany: jest.fn().mockResolvedValue([{ whatsappId: 'wa', instagramId: 'ig' }]) },
      customerOrderLink: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest
        .fn()
        .mockResolvedValue([
          order('1', 'wa', 'PEN'),
          order('2', 'ig', 'USD'),
          order('3', null, 'PEN'),
        ]),
      $transaction: jest.fn((action: (client: unknown) => unknown) => action(prisma)),
    };
    const service = new CustomersService(prisma as unknown as PrismaService);
    const result = await service.list('tenant', { page: 1, segment: 'returning' });

    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      key: 'conversation-wa', paidOrderCount: 2,
      channels: ['WHATSAPP', 'INSTAGRAM', 'WEB'],
      totals: [{ currency: 'PEN', totalCents: 1500 }, { currency: 'USD', totalCents: 1500 }],
    });
    expect(prisma.customerIdentityLink.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tenantId: 'tenant', revokedAt: null, whatsappConfirmedAt: { not: null }, instagramConfirmedAt: { not: null },
      }),
    }));
    expect((await service.list('tenant', { page: 1, segment: 'first_purchase' })).items.map(item => item.key))
      .toEqual(['order-3']);
    const webCustomers = await service.list('tenant', { page: 1, channel: 'WEB', sort: 'orders', direction: 'asc' });
    expect(webCustomers.items.map(item => item.key)).toEqual(['order-3', 'conversation-wa']);
    const instagramCustomers = await service.list('tenant', { page: 1, channel: 'INSTAGRAM', segment: 'returning' });
    expect(instagramCustomers.items).toEqual([expect.objectContaining({
      conversationId: 'wa', latestOrderId: '1',
    })]);
  });
});
