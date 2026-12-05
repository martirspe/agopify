const AFFIRMATIVE =
  /^(si+|claro|claro que si|ok|okey|oki|dale|ya|ya pues|ya dale|listo|va|de una|obvio|perfecto|bueno|porfa|por favor|si por favor|si porfa|si dale|si claro|si ya|sale|claro al toke|al toke|de una pues|vamos|hagamoslo|dale pues)$/;
const DECLINE =
  /^(?:no+|no gracias|ahora no|luego|despues|mas tarde|dejalo|dejalo asi|paso|mejor no|no por ahora|todavia no)(?:\s+(?:gracias|luego|despues|mas tarde|por ahora|todavia|mejor))*$/;
const ORDINAL =
  /\b(?:el |la )?(primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|ultim[oa]|1ro|2do|3ro|4to|5to)\b/;
const INFORMATION_REQUEST =
  /^(?:adelante|me interesa|si quiero|(?:si )?quiero (?:saber(?: mas)?|ver(?:lo)?)|cuentame mas|dime mas)$/;

export type PendingInteraction =
  | { kind: 'offer' }
  | { kind: 'choice'; optionCount?: number };

export type ConversationContinuation =
  | { kind: 'accept' | 'decline' | 'clarify_choice' | 'independent' }
  | { kind: 'select'; index: number };

export function resolveChoiceOrdinal(ordinal: number | 'last', optionCount: number) {
  const index = ordinal === 'last' ? optionCount - 1 : ordinal;
  return index >= 0 && index < optionCount
    ? { kind: 'select' as const, index }
    : { kind: 'clarify_choice' as const };
}

export function normalizeConversationText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function normalizeShortReply(text: string): string {
  return normalizeConversationText(text)
    .replace(/[\p{P}\p{S}\p{Extended_Pictographic}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBareAffirmative(reply: string): boolean {
  return AFFIRMATIVE.test(reply);
}

export function isBareDecline(reply: string): boolean {
  return DECLINE.test(reply);
}

export function ordinalReference(text: string, standalone = false): number | 'last' | null {
  const normalized = normalizeConversationText(text);
  const match = ORDINAL.exec(normalized);
  if (!match) return null;
  if (match[0] !== normalized && (standalone || !/^(?:el|la) /.test(match[0]))) return null;
  const token = match[1];
  if (/^(primer|1)/.test(token)) return 0;
  if (/^(segund|2)/.test(token)) return 1;
  if (/^(tercer|3)/.test(token)) return 2;
  if (/^(cuart|4)/.test(token)) return 3;
  if (/^(quint|5)/.test(token)) return 4;
  return 'last';
}

export function lastConversationQuestion(text: string): string {
  return normalizeConversationText(text.match(/[^.!?¿\n]+\?/g)?.at(-1) ?? '');
}

export function pendingInteractionFromQuestion(question: string): PendingInteraction | undefined {
  const alternatives = question.match(/\b(?:prefieres|quieres|gustaria|empezamos)\b\s*,?([^?]*\bo\b[^?]*)/)?.[1];
  if (alternatives) {
    const separatorCount = [...alternatives.matchAll(/\bo\b/g)].length;
    return { kind: 'choice', optionCount: alternatives.includes(',') ? undefined : separatorCount + 1 };
  }
  if (/\b(?:cual (?:prefieres|eliges|quieres)|con cual te quedas)\b/.test(question)) return { kind: 'choice' };
  if (/\b(?:quieres|gustaria|empezamos|te ayudo|te muestro|te explico|te cuento)\b/.test(question)) return { kind: 'offer' };
  return undefined;
}

export function pendingInteractionFromReply(text: string): PendingInteraction | undefined {
  const pending = pendingInteractionFromQuestion(lastConversationQuestion(text));
  if (pending?.kind !== 'choice' || pending.optionCount !== undefined) return pending;
  const numberedOptions = [...text.matchAll(/^\s*(\d+)[.)]\s+\S/gm)];
  if (numberedOptions.length < 2 || !numberedOptions.every((match, index) => Number(match[1]) === index + 1)) {
    return pending;
  }
  return { kind: 'choice', optionCount: numberedOptions.length };
}

/** Resolves a short reply against the last interaction supplied by its profile. */
export function understandConversationTurn(
  text: string,
  pending?: PendingInteraction,
  allowInformationRequest = false,
) {
  const normalized = normalizeShortReply(text);
  const affirms = isBareAffirmative(normalized);
  const declines = isBareDecline(normalized);
  const reference = normalized.replace(/^(?:prefiero|elijo|me gusta|me interesa|me quedo con|quiero) (?=(?:el|la) )/, '');
  const ordinal = ordinalReference(reference, true);
  const accepts = affirms || (allowInformationRequest && INFORMATION_REQUEST.test(normalized));
  let continuation: ConversationContinuation = { kind: 'independent' };
  if (pending && declines) {
    continuation = { kind: 'decline' };
  } else if (pending?.kind === 'choice') {
    const count = pending.optionCount;
    if (ordinal !== null && count !== undefined) {
      continuation = resolveChoiceOrdinal(ordinal, count);
    } else if (accepts || ordinal !== null) {
      continuation = { kind: 'clarify_choice' };
    }
  } else if (pending?.kind === 'offer' && accepts) {
    continuation = { kind: 'accept' };
  }
  return {
    normalized,
    affirms,
    declines,
    ordinal,
    accepts,
    continuation,
  };
}
