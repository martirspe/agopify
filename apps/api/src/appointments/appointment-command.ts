import { normalizeText } from '../agent-runtime/conversation-context';
import {
  isPurchaseAffirmativeText,
  isPurchaseCommitAnaphora,
  looksLikeOptionPick,
} from '../agent-runtime/conversation-understanding';

export type AppointmentCommand =
  | { action: 'offer' | 'clarify' | 'clarify_follow_up' }
  | { action: 'select' | 'confirm' | 'status'; code: string };

const codeActions = { elegir: 'select', confirmar: 'confirm', consultar: 'status' } as const;

export function readAppointmentCommand(messages: readonly string[]): AppointmentCommand | undefined {
  for (const message of messages) {
    const text = normalizeText(message).replace(/[.!?]+$/, '');
    const match = /^(elegir|confirmar|consultar) reserva ([a-f0-9]{8})$/.exec(text);
    const startsBooking = /^(?:quiero )?reservar (?:una )?cita$/.test(text) || text === 'reservar';
    if (!match && !startsBooking) continue;
    if (messages.length > 1) return { action: 'clarify' };
    if (match) return { action: codeActions[match[1] as keyof typeof codeActions], code: match[2] };
    return { action: 'offer' };
  }
  const text = messages.join('\n');
  if (isPurchaseAffirmativeText(text) || isPurchaseCommitAnaphora(text) ||
      looksLikeOptionPick(text) || /^(?:si,? )?confirmo[.!]?$/.test(normalizeText(text))) {
    return { action: 'clarify_follow_up' };
  }
  return undefined;
}
