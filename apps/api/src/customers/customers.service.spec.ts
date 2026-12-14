import type { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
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
      order: { findMany: jest.fn().mockResolvedValue([order('1', 'wa', 'PEN'), order('2', 'ig', 'USD'), order('3', null, 'PEN')]) },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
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
