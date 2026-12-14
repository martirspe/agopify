import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');
const publicFields = {
  sharePreferences: true, id: true, whatsappId: true, instagramId: true, expiresAt: true,
  whatsappConfirmedAt: true, instagramConfirmedAt: true, revokedAt: true,
} as const;

@Injectable()
export class CustomerIdentityService {
  constructor(private readonly prisma: PrismaService) {}

  async begin(tenantId: string, actorId: string, conversationId: string, peerId: string, sharePreferences = false) {
    const code = randomBytes(16).toString('hex');
    const link = await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('customer-identity'), hashtext(${tenantId}))`;
      const threads = await tx.conversation.findMany({
        where: { tenantId, id: { in: [conversationId, peerId] }, externalThreadId: { not: null }, channel: { tenantId } },
        select: { id: true, channel: { select: { type: true } } },
      });
      if (threads.length !== 2) throw new NotFoundException('Conversaciones no disponibles.');
      const whatsapp = threads.find(thread => thread.channel.type === 'WHATSAPP');
      const instagram = threads.find(thread => thread.channel.type === 'INSTAGRAM');
      if (!whatsapp || !instagram) throw new BadRequestException('Selecciona una conversación de WhatsApp y otra de Instagram.');
      const now = new Date();
      const active = await tx.customerIdentityLink.findFirst({
        where: {
          tenantId, revokedAt: null,
          AND: [
            { OR: [{ whatsappId: whatsapp.id }, { instagramId: instagram.id }] },
            { OR: [{ expiresAt: { gt: now } }, { whatsappConfirmedAt: { not: null }, instagramConfirmedAt: { not: null } }] },
          ],
        },
        select: { id: true },
      });
      if (active) throw new ConflictException('Una conversación ya tiene una verificación pendiente o un vínculo vigente.');
      return tx.customerIdentityLink.create({
        data: { tenantId, whatsappId: whatsapp.id, instagramId: instagram.id, codeHash: hashCode(code),
          createdBy: actorId, sharePreferences, expiresAt: new Date(now.getTime() + 15 * 60_000) },
        select: publicFields,
      });
    });
    return { ...link, command: `${sharePreferences ? 'COMPARTIR PREFERENCIAS' : 'VINCULAR'} ${code}` };
  }

  async preferencePeer(tenantId: string, conversationId: string) {
    const link = await this.prisma.customerIdentityLink.findFirst({
      where: {
        tenantId, sharePreferences: true, revokedAt: null,
        whatsappConfirmedAt: { not: null }, instagramConfirmedAt: { not: null },
        whatsapp: { tenantId, channel: { tenantId, type: 'WHATSAPP' } },
        instagram: { tenantId, channel: { tenantId, type: 'INSTAGRAM' } },
        OR: [{ whatsappId: conversationId }, { instagramId: conversationId }],
      },
      select: {
        id: true,
        whatsapp: { select: { id: true, channelId: true, externalThreadId: true } },
        instagram: { select: { id: true, channelId: true, externalThreadId: true } },
      },
    });
    if (!link) return null;
    const isWhatsApp = link.whatsapp.id === conversationId;
    return {
      linkId: link.id,
      thread: isWhatsApp ? link.instagram : link.whatsapp,
      channel: isWhatsApp ? 'INSTAGRAM' as const : 'WHATSAPP' as const,
    };
  }

  async list(tenantId: string, conversationId: string) {
    return this.prisma.customerIdentityLink.findMany({
      where: { tenantId, OR: [{ whatsappId: conversationId }, { instagramId: conversationId }] },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: publicFields,
    });
  }

  async revoke(tenantId: string, actorId: string, conversationId: string, id: string) {
    const result = await this.prisma.customerIdentityLink.updateMany({
      where: { id, tenantId, revokedAt: null, OR: [{ whatsappId: conversationId }, { instagramId: conversationId }] },
      data: { revokedAt: new Date(), revokedBy: actorId },
    });
    if (!result.count) throw new NotFoundException('Vínculo activo no encontrado.');
    return { revoked: true };
  }

  async confirm(tenantId: string, conversationId: string, channel: 'WHATSAPP' | 'INSTAGRAM', code: string, sharePreferences = false) {
    await this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('customer-identity'), hashtext(${tenantId}))`;
      const now = new Date();
      const side = channel === 'WHATSAPP'
        ? { where: { whatsappId: conversationId, whatsappConfirmedAt: null }, data: { whatsappConfirmedAt: now } }
        : { where: { instagramId: conversationId, instagramConfirmedAt: null }, data: { instagramConfirmedAt: now } };
      await tx.customerIdentityLink.updateMany({
        where: { tenantId, ...side.where, sharePreferences, codeHash: hashCode(code), revokedAt: null, expiresAt: { gt: now } },
        data: side.data,
      });
    });
  }
}
