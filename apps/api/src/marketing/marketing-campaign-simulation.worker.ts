import {
  ForbiddenException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { ConversionInfrastructure } from '../conversion/conversion-infrastructure.service';
import { PrismaService } from '../prisma/prisma.service';
import { MarketingCampaignService } from './marketing-campaign.service';

type SimulationJob = {
  tenantId: string;
  campaignId: string;
  revision: number;
};

const queueName = 'marketing-campaign-simulation';
const batchSize = 50;
const pollMs = 10_000;

@Injectable()
export class MarketingCampaignSimulationWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(MarketingCampaignSimulationWorker.name);
  private queue?: Queue<SimulationJob>;
  private worker?: Worker<SimulationJob>;
  private timer?: NodeJS.Timeout;
  private reconciliation?: Promise<void>;

  constructor(
    private readonly infrastructure: ConversionInfrastructure,
    private readonly prisma: PrismaService,
    private readonly campaigns: MarketingCampaignService,
  ) {}

  onApplicationBootstrap() {
    if (
      this.infrastructure.config.get(
        'MARKETING_CAMPAIGN_SIMULATION_WORKER_ENABLED',
      ) !== 'true'
    )
      return;
    const connection = this.infrastructure.connection;
    if (!connection) {
      this.logger.warn('Scheduled campaign simulations need Redis');
      return;
    }
    this.queue = new Queue<SimulationJob>(queueName, {
      connection: {
        ...connection,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      },
      defaultJobOptions: {
        attempts: 3,
        stackTraceLimit: 0,
        backoff: { type: 'exponential', delay: 2000, jitter: 0.25 },
        removeOnComplete: true,
        removeOnFail: { age: 86_400, count: 1000 },
      },
    });
    this.worker = new Worker<SimulationJob>(
      queueName,
      ({ data }) => this.execute(data),
      { connection, concurrency: 1, limiter: { max: 2, duration: 1000 } },
    );
    this.queue.on('error', () =>
      this.logger.warn('Campaign simulation queue unavailable'),
    );
    this.worker.on('error', () =>
      this.logger.warn('Campaign simulation worker unavailable'),
    );
    const tick = () =>
      void this.reconcile().catch(() =>
        this.logger.warn('Campaign simulation reconciliation unavailable'),
      );
    this.timer = setInterval(tick, pollMs);
    this.timer.unref();
    tick();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    const queue = this.queue;
    this.queue = undefined;
    await queue?.close();
    await this.reconciliation?.catch(() => undefined);
    await this.worker?.close(!this.worker.isRunning());
  }

  async reconcile() {
    if (!this.queue) return;
    if (this.reconciliation) return this.reconciliation;
    const pending = this.enqueueDue(this.queue);
    this.reconciliation = pending;
    try {
      await pending;
    } finally {
      this.reconciliation = undefined;
    }
  }

  private async enqueueDue(queue: Queue<SimulationJob>) {
    const due = await this.prisma.marketingCampaignSimulationJob.findMany({
      where: { status: 'PENDING', dueAt: { lte: new Date() } },
      orderBy: [{ dueAt: 'asc' }, { campaignId: 'asc' }],
      take: batchSize,
      select: { tenantId: true, campaignId: true, revision: true, dueAt: true },
    });
    if (!due.length) return;
    const settled = await this.prisma.marketingCampaignSimulation.findMany({
      where: {
        OR: due.map(({ tenantId, campaignId, revision }) => ({
          tenantId,
          campaignId,
          revision,
        })),
      },
      select: { campaignId: true, revision: true },
    });
    const executionIds = new Set(
      settled.map(({ campaignId, revision }) => campaignId + '-' + revision),
    );
    for (const { dueAt, ...data } of due) {
      if (!this.queue) return;
      const jobId = data.campaignId + '-' + data.revision;
      const where = { ...data, dueAt, status: 'PENDING' as const };
      if (executionIds.has(jobId)) {
        await this.prisma.marketingCampaignSimulationJob.updateMany({
          where,
          data: { status: 'COMPLETED' },
        });
        continue;
      }

      const existing = await queue.getJob(jobId);
      if (!existing) {
        await queue.add('simulate', data, { jobId });
        continue;
      }
      const state = await existing.getState();
      if (state === 'failed' || state === 'completed') {
        const execution =
          await this.prisma.marketingCampaignSimulation.findUnique({
            where: { tenantId_campaignId_revision: data },
            select: { revision: true },
          });
        const settled =
          await this.prisma.marketingCampaignSimulationJob.updateMany({
            where,
            data: { status: execution ? 'COMPLETED' : 'FAILED' },
          });
        if (!execution && settled.count)
          this.logger.warn('Terminal campaign job has no persisted execution');
      }
    }
  }

  private async execute(data: SimulationJob) {
    const where = { ...data, status: 'PENDING' as const };
    const job = await this.prisma.marketingCampaignSimulationJob.findFirst({
      where,
    });
    if (!job || job.dueAt.getTime() > Date.now()) return;

    try {
      await this.campaigns.executeSimulation(
        data.tenantId,
        data.campaignId,
        data.revision,
      );
    } catch (error) {
      // A saved revision replaces the source row even if Redis already delivered the old job.
      if (!(await this.prisma.marketingCampaignSimulationJob.count({ where })))
        return;
      if (error instanceof ForbiddenException)
        throw new UnrecoverableError(
          'Campaign simulation is unavailable for this plan',
        );
      throw new Error('Scheduled campaign simulation failed');
    }
    await this.prisma.marketingCampaignSimulationJob.updateMany({
      where,
      data: { status: 'COMPLETED' },
    });
  }
}
