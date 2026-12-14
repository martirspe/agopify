import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { randomUUID } from 'node:crypto';
import { MarketingConsentController } from '../src/marketing/marketing-consent.controller';
import { MarketingConsentRetentionService } from '../src/marketing/marketing-consent-retention.service';
import { MarketingConsentService } from '../src/marketing/marketing-consent.service';
import { recordWhatsAppConsent } from '../src/marketing/whatsapp-consent';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing WhatsApp consent (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const config = new ConfigService();
  const retention = new MarketingConsentRetentionService(config, prisma);
  const service = new MarketingConsentService(
    new PlanLimitsService(prisma),
    prisma,
    retention,
  );
  const controller = new MarketingConsentController(service);

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
  });

  afterAll(() => prisma.$disconnect());

  it('audits explicit changes, ignores replays and keeps revocation scoped to the tenant', async () => {
    const slugs = [`consent-${randomUUID()}`, `consent-${randomUUID()}`];
    const recipient = '51900000000';
    try {
      const [a, b] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: { name: slug, slug, planTier: 'GROW', planTrial: false },
          }),
        ),
      );
      const threads = await Promise.all(
        [a.id, a.id, b.id].map(async (tenantId) => {
          const channel = await prisma.channel.create({
            data: { tenantId, type: 'WHATSAPP', externalId: randomUUID() },
          });
          return prisma.conversation.create({
            data: {
              tenantId,
              channelId: channel.id,
              externalThreadId: recipient,
            },
          });
        }),
      );
      const [first, otherSender, otherTenant] = threads;
      const user = {
        tenantId: a.id,
        userId: 'manager',
        email: 'operator@example.test',
        membershipRole: 'OWNER',
      };
      const record = (
        text: string,
        receivedAt: number,
        messageId = randomUUID(),
      ) =>
        prisma.$transaction((tx) =>
          recordWhatsAppConsent(tx, {
            tenantId: a.id,
            conversationId: first.id,
            threadId: recipient,
            text,
            receivedAt,
            messageId,
          }),
        );
      const grant = 'Acepto recibir promociones por WhatsApp';
      const timestamp = Date.now() - 5_000;
      await record('Quisiera ver las promociones', timestamp);
      await expect(controller.inspect(user, first.id)).resolves.toMatchObject({
        status: 'UNKNOWN',
        dispatch: { decision: 'DENY' },
      });
      const evidence = randomUUID();
      await record(grant, timestamp, evidence);
      await record(grant, timestamp, evidence);
      await expect(
        controller.inspect(user, otherSender.id),
      ).resolves.toMatchObject({
        status: 'GRANTED',
        dispatch: { decision: 'DENY' },
      });
      await expect(controller.inspect(user, otherTenant.id)).rejects.toThrow(
        NotFoundException,
      );
      expect(() =>
        controller.revoke({ ...user, membershipRole: 'AGENT' }, first.id),
      ).toThrow(ForbiddenException);
      await record('BAJA', timestamp);
      await record(grant, timestamp - 1_000);
      await expect(controller.inspect(user, first.id)).resolves.toMatchObject({
        status: 'REVOKED',
        event: { source: 'WHATSAPP_INBOUND' },
      });
      await controller.revoke(user, otherSender.id);
      await expect(controller.inspect(user, first.id)).resolves.toMatchObject({
        event: { source: 'OPERATOR' },
        dispatch: { reason: 'RECIPIENT_OPTED_OUT' },
      });
      await expect(
        service.inspect(b.id, otherTenant.id),
      ).resolves.toMatchObject({ status: 'UNKNOWN' });
      const history = await prisma.marketingConsentEvent.findMany({
        where: { tenantId: a.id },
      });
      expect(history).toHaveLength(4);
      expect(history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ actorId: user.userId, source: 'OPERATOR' }),
        ]),
      );
      await service.revoke(b.id, otherTenant.id, user.userId);
      expect(() =>
        controller.eraseEvidence(
          { ...user, membershipRole: 'AGENT' },
          first.id,
        ),
      ).toThrow(ForbiddenException);
      await expect(
        controller.eraseEvidence(user, otherTenant.id),
      ).rejects.toThrow(NotFoundException);
      await prisma.tenant.update({
        where: { id: a.id },
        data: { planTier: 'START' },
      });
      await controller.eraseEvidence(user, otherSender.id);
      const erased = await prisma.marketingConsentEvent.findMany({
        where: { tenantId: a.id },
      });
      expect(erased).toHaveLength(4);
      for (const event of erased) {
        expect(event).toMatchObject({
          actorId: null,
          conversationId: null,
          messageId: null,
        });
        expect(event.evidenceErasedAt).toBeInstanceOf(Date);
      }
      await controller.eraseEvidence(user, first.id);
      await record(grant, timestamp, evidence);
      expect(
        await prisma.marketingConsentEvent.findMany({
          where: { tenantId: a.id },
        }),
      ).toEqual(expect.arrayContaining(erased));
      expect(
        await prisma.marketingConsentEvent.count({ where: { tenantId: a.id } }),
      ).toBe(4);
      expect(
        await prisma.marketingConsentEvent.findFirst({
          where: { tenantId: b.id },
        }),
      ).toMatchObject({
        conversationId: otherTenant.id,
        evidenceErasedAt: null,
      });
      await prisma.tenant.update({
        where: { id: a.id },
        data: { planTier: 'GROW' },
      });
      await expect(controller.inspect(user, first.id)).resolves.toMatchObject({
        status: 'REVOKED',
        dispatch: { decision: 'DENY', reason: 'RECIPIENT_OPTED_OUT' },
      });
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });

  it('expires old evidence in a bounded sweep and fails closed before the sweep', async () => {
    const slug = `retention-${randomUUID()}`;
    const tenant = await prisma.tenant.create({
      data: { name: slug, slug, planTier: 'GROW', planTrial: false },
    });
    const threadId = '51900000001';
    const old = Date.now() - 2 * 86_400_000;
    try {
      const channel = await prisma.channel.create({
        data: {
          tenantId: tenant.id,
          type: 'WHATSAPP',
          externalId: randomUUID(),
        },
      });
      const conversation = await prisma.conversation.create({
        data: {
          tenantId: tenant.id,
          channelId: channel.id,
          externalThreadId: threadId,
        },
      });
      const record = (receivedAt: number, messageId: string) =>
        recordWhatsAppConsent(prisma, {
          tenantId: tenant.id,
          threadId,
          conversationId: conversation.id,
          receivedAt,
          messageId,
          text: 'Acepto recibir promociones por WhatsApp',
        });
      const oldMessage = randomUUID();
      await record(old, oldMessage);
      config.set('MARKETING_CONSENT_EVIDENCE_RETENTION_DAYS', 1);
      await expect(
        service.inspect(tenant.id, conversation.id),
      ).resolves.toMatchObject({
        status: 'UNKNOWN',
        event: null,
        dispatch: { decision: 'DENY', reason: 'CONSENT_MISSING' },
      });
      const newMessage = randomUUID();
      await record(Date.now(), newMessage);
      await retention.eraseExpired(new Date(old));
      await record(old, oldMessage);
      const history = await prisma.marketingConsentEvent.findMany({
        where: { tenantId: tenant.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(history).toMatchObject([
        {
          messageId: null,
          conversationId: null,
        },
        {
          messageId: newMessage,
          conversationId: conversation.id,
          evidenceErasedAt: null,
        },
      ]);
      expect(history[0].evidenceErasedAt).toBeInstanceOf(Date);
      await expect(
        service.inspect(tenant.id, conversation.id),
      ).resolves.toMatchObject({ status: 'GRANTED' });
      await service.eraseEvidence(tenant.id, conversation.id);
      await expect(
        service.inspect(tenant.id, conversation.id),
      ).resolves.toMatchObject({ status: 'UNKNOWN', event: null });
    } finally {
      config.set('MARKETING_CONSENT_EVIDENCE_RETENTION_DAYS', 0);
      await prisma.tenant.delete({ where: { id: tenant.id } });
    }
  });
});
