import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { asWhatsAppMetadata } from '../channels/whatsapp-metadata';
import type { PrismaService } from '../prisma/prisma.service';

export async function resolveMarketingWhatsAppConnection(
  db: Pick<PrismaService, 'channel'>,
  tenantId: string,
  channelId: string,
) {
  const channel = await db.channel.findFirst({
    where: { id: channelId, tenantId, type: 'WHATSAPP' },
    select: {
      metadata: true,
      externalId: true,
      healthStatus: true,
      tenant: { select: { suspendedAt: true } },
    },
  });
  if (!channel)
    throw new NotFoundException('Emisor de WhatsApp no encontrado.');
  if (channel.tenant.suspendedAt)
    throw new ForbiddenException('El comercio está suspendido.');
  const metadata = asWhatsAppMetadata(channel.metadata);
  if (
    !metadata?.wabaId ||
    !/^\d+$/.test(metadata.wabaId) ||
    !channel.externalId ||
    channel.healthStatus !== 'CONNECTED' ||
    channel.externalId !== metadata.phoneNumberId
  ) {
    throw new ConflictException(
      'Conecta un emisor de WhatsApp con una cuenta válida para consultar sus plantillas.',
    );
  }
  return { ...metadata, wabaId: metadata.wabaId };
}
