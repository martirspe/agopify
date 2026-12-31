import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketingAutomationService } from './marketing-automation.service';

@Injectable()
export class MarketingAutomationSimulationWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(
    MarketingAutomationSimulationWorker.name,
  );
  private timer?: NodeJS.Timeout;
  private pending?: Promise<void>;

  constructor(
    private readonly config: ConfigService,
    private readonly automations: MarketingAutomationService,
  ) {}

  onApplicationBootstrap() {
    if (!this.syntheticEnabled && !this.domainEnabled) return;
    const tick = () => {
      void this.reconcile().catch(() =>
        this.logger.warn('Automation simulation reconciliation unavailable'),
      );
    };
    this.timer = setInterval(tick, 10_000);
    this.timer.unref();
    tick();
  }

  async reconcile() {
    this.pending ??= this.processDue().finally(() => {
      this.pending = undefined;
    });
    await this.pending;
  }

  private get syntheticEnabled() {
    return (
      this.config.get('MARKETING_AUTOMATION_SIMULATION_WORKER_ENABLED') ===
      'true'
    );
  }

  private get domainEnabled() {
    return (
      this.config.get('MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED') === 'true'
    );
  }

  private async processDue() {
    if (!this.syntheticEnabled && !this.domainEnabled) return;
    const domainOnly =
      this.syntheticEnabled === this.domainEnabled
        ? undefined
        : this.domainEnabled;
    await this.automations.resumeDue(undefined, domainOnly);
    if (this.domainEnabled) await this.automations.consumeDomainEvents();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.pending?.catch(() => undefined);
  }
}
