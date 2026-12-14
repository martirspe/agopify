import { createHash } from 'node:crypto';
import type { MarketingConsentStatus, Prisma } from '@prisma/client';

export const MARKETING_PURPOSE = 'PROMOTIONAL';
export const CONSENT_VERSION = 1;

export function whatsappRecipientKey(tenantId: string, threadId: string) {
  const recipient = threadId.replace(/^\+/, '');
  if (!/^\d{5,20}$/.test(recipient)) return null;
  return createHash('sha256')
    .update(JSON.stringify([tenantId, 'WHATSAPP', recipient]))
    .digest('hex');
}

export function readWhatsAppConsentCommand(
  text: string,
): MarketingConsentStatus | null {
  const command = text
    .trim()
    .toLocaleLowerCase('es')
    .replace(/[.!]+$/, '');
  if (command === 'acepto recibir promociones por whatsapp') return 'GRANTED';
  if (
    [
      'stop',
      'baja',
      'no quiero recibir promociones',
      'no quiero recibir más promociones',
    ].includes(command)
  )
    return 'REVOKED';
  return null;
}

export async function recordWhatsAppConsent(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    threadId: string;
    conversationId: string;
    messageId: string;
    receivedAt: number;
    text: string;
  },
) {
  const status = readWhatsAppConsentCommand(input.text);
  if (!status) return;
  const recipientKey = whatsappRecipientKey(input.tenantId, input.threadId);
  if (!recipientKey) return;
  await tx.marketingConsentEvent.createMany({
    skipDuplicates: true,
    data: {
      tenantId: input.tenantId,
      recipientKey,
      channel: 'WHATSAPP',
      purpose: MARKETING_PURPOSE,
      status,
      source: 'WHATSAPP_INBOUND',
      version: CONSENT_VERSION,
      conversationId: input.conversationId,
      messageId: input.messageId,
      messageKey: createHash('sha256').update(input.messageId).digest('hex'),
      occurredAt: new Date(input.receivedAt),
    },
  });
}
