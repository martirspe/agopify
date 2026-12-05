import type { Prisma } from '@prisma/client';

export const WHATSAPP_AUDIO_PENDING = '[Mensaje de voz pendiente de transcripción]';
export const WHATSAPP_AUDIO_UNREADABLE = '[Mensaje de voz sin transcripción]';
export const WHATSAPP_AUDIO_RETRY = 'No pude entender el audio. ¿Puedes reenviarlo o escribir tu consulta?';

export function readWhatsAppAudio(metadata: Prisma.JsonValue) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) ||
      metadata.source !== 'whatsapp_audio') return null;
  return {
    mediaId: typeof metadata.mediaId === 'string' ? metadata.mediaId : null,
    unreadable: metadata.unreadable === true,
  };
}
