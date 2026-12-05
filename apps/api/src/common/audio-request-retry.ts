import { setTimeout as delay } from 'node:timers/promises';

const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export class AudioHttpError extends Error {
  readonly retryable: boolean;
  readonly retryAfterMs: number;

  constructor(response: Response, message: string, refreshMediaUrl = false) {
    super(message);
    this.retryable = RETRYABLE_STATUSES.has(response.status) ||
      (refreshMediaUrl && response.status === 404);
    const header = response.headers.get('retry-after');
    this.retryAfterMs = header
      ? Math.max(0, /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) || 0
      : 0;
  }
}

export async function retryAudioRequest<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  attemptTimeoutMs: number,
  totalTimeoutMs: number,
): Promise<T> {
  const total = AbortSignal.timeout(totalTimeoutMs);
  const deadline = performance.now() + totalTimeoutMs;
  for (let attempt = 0; ; attempt++) {
    total.throwIfAborted();
    const signal = AbortSignal.any([total, AbortSignal.timeout(attemptTimeoutMs)]);
    try {
      return await operation(signal);
    } catch (error) {
      const retryable = error instanceof AudioHttpError
        ? error.retryable
        : signal.aborted || (error instanceof TypeError && error.cause instanceof Error &&
          'code' in error.cause);
      if (attempt >= 1 || !retryable || total.aborted) throw error;
      const jitteredDelay = 250 + Math.random() * 250;
      const waitMs = Math.max(jitteredDelay, error instanceof AudioHttpError ? error.retryAfterMs : 0);
      if (performance.now() + waitMs + 1000 >= deadline) throw error;
      await delay(waitMs, undefined, { signal: total });
    }
  }
}
