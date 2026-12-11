import { ConfigService } from '@nestjs/config';

export function salesDebounceMs(config: ConfigService): number {
  return Math.max(0, Number(config.get('SALES_DEBOUNCE_MS', 2000)));
}
