import type { Prisma } from '@prisma/client';

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const REMINDER_CONSENT = 'recuérdenme el pago por whatsapp';
export const EXTENDED_REMINDER_CONSENT = 'autorizo un recordatorio de pago por whatsapp en los próximos 7 días';
export const EXTENDED_REMINDER_WINDOW_MS = 7 * WHATSAPP_WINDOW_MS;
export const PAYMENT_REMINDER_TEMPLATE_NAME = 'agopify_recordatorio_pago';
export const REMINDER_TEXT =
  'Como acordamos, te recordamos que tienes un pago pendiente. Si ya pagaste o necesitas ayuda, responde aquí para que el equipo pueda ayudarte. Para dejar de recibir recordatorios, responde BAJA.';

function normalize(text: string): string {
  return text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[.!]+$/u, '');
}

export function isReminderOptOut(text: string): boolean {
  return ['baja', 'stop', 'cancelar recordatorio', 'no quiero recibir recordatorios',
    'no me envíen más mensajes', 'no me escriban más'].some((phrase) => normalize(phrase) === normalize(text));
}

export function isReminderConsent(text: string): boolean {
  return [REMINDER_CONSENT, EXTENDED_REMINDER_CONSENT].some(phrase => normalize(text) === normalize(phrase));
}

export function readReminderConsent(message: { body: string; metadata: Prisma.JsonValue }) {
  const { metadata } = message;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || !isReminderConsent(message.body)) return null;
  const { whatsappReceivedAt, paymentReminderOrderId } = metadata;
  if (typeof whatsappReceivedAt !== 'number' || typeof paymentReminderOrderId !== 'string') return null;
  const consentAt = new Date(whatsappReceivedAt);
  return Number.isFinite(consentAt.getTime()) ? {
    consentAt, orderId: paymentReminderOrderId,
    extended: normalize(message.body) === normalize(EXTENDED_REMINDER_CONSENT),
  } : null;
}
