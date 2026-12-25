export const AI_RUNTIME_MODES = [
  'inherit',
  'ai_core',
  'shadow',
] as const;
export type AiRuntimeMode = (typeof AI_RUNTIME_MODES)[number];

export function normalizeAiRuntimeMode(value: unknown): AiRuntimeMode {
  return AI_RUNTIME_MODES.includes(value as AiRuntimeMode)
    ? (value as AiRuntimeMode)
    : 'ai_core';
}

/**
 * Whether inbound messages for this agent use the durable AI Core inbox
 * (`SalesGatewayService`).
 * Shadow is durable: it processes and records but never sends (see `isShadowAiCore`).
 */
export function usesDurableAiCore(
  _envMode: string | undefined,
  _agentMode: string | null | undefined,
): boolean {
  return true;
}

/** Shadow processes the full turn and persists traces but must not message the customer. */
export function isShadowAiCore(
  envMode: string | undefined,
  agentMode: string | null | undefined,
): boolean {
  const agent = normalizeAiRuntimeMode(agentMode);
  if (agent === 'shadow') return true;
  if (agent === 'ai_core') return false;
  return (envMode ?? '') === 'shadow';
}
