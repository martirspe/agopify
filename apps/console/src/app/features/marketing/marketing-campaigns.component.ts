import { CurrencyPipe, DatePipe, PercentPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DsBannerComponent,
  DsButtonComponent,
  DsFormSectionComponent,
  DsSelectComponent,
} from '@agopify/ui';
import {
  MarketingApiService,
  type MarketingAudience,
  type CampaignDraft,
  type ExperimentMetric,
  type CampaignRecurrence,
  type CampaignContentRequirements,
  type CampaignExperimentObservations,
  type CampaignSimulation,
  type CampaignSimulatedExecution,
  type CampaignSimulationMetrics,
  type MarketingCampaign,
  type WhatsAppMarketingTemplate,
} from '../../core/api/marketing-api.service';
import { MessagingApiService, type ChannelDto } from '../../core/api/messaging-api.service';
import { MarketingAttributionComponent } from './marketing-attribution.component';
import { AgoProductsComponent } from './ago-products.component';
import { proposeCampaign } from './ago-campaign-proposal';
import { simulationInsights } from './ago-campaign-insights';
import { experimentSampleSize } from './experiment-sample-size';

const emptyDraft: CampaignDraft = {
  name: '',
  description: null,
  objective: null,
  senderId: null,
  audienceId: null,
  templateId: null,
  templateVariables: [],
  headerMediaFormat: null,
  headerMediaUrl: null,
  frequencyLimit: null,
};

@Component({
  selector: 'app-marketing-campaigns',
  imports: [
    MarketingAttributionComponent,
    AgoProductsComponent,
    CurrencyPipe,
    PercentPipe,
    DatePipe,
    FormsModule,
    DsBannerComponent,
    DsButtonComponent,
    DsFormSectionComponent,
    DsSelectComponent,
  ],
  templateUrl: './marketing-campaigns.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingCampaignsComponent {
  private readonly api = inject(MarketingApiService);
  private readonly messaging = inject(MessagingApiService);
  protected readonly campaigns = signal<MarketingCampaign[] | null>(null);
  protected readonly senders = signal<ChannelDto[]>([]);
  protected readonly audiences = signal<MarketingAudience[]>([]);
  protected readonly templates = signal<WhatsAppMarketingTemplate[]>([]);
  protected readonly simulation = signal<CampaignSimulation | null>(null);
  protected readonly experimentControl = signal<number | null>(null);
  protected readonly experimentMetrics: Record<ExperimentMetric, string> = {
    CONVERSIONS: 'Conversiones',
    NET_REVENUE: 'Ingresos netos atribuidos',
    REPLIES: 'Respuestas verificadas',
    BUTTON_INTERACTIONS: 'Interacciones de botón verificadas',
  };
  protected readonly experimentMetricOptions = Object.entries(this.experimentMetrics);
  protected readonly experimentSampleSize = experimentSampleSize;
  protected readonly simulationInsights = simulationInsights;
  protected readonly productsOpen = signal(false);
  protected readonly executions = signal<CampaignSimulatedExecution[]>([]);
  protected readonly experimentObservations = signal<CampaignExperimentObservations | null>(null);
  protected readonly experimentSampleStatus = {
    NO_VERIFIED_EXPOSURES: 'Sin exposiciones verificadas',
    WINDOW_OPEN: 'Ventana de medición abierta',
    INSUFFICIENT_SAMPLE: 'Muestra insuficiente',
    DESCRIPTIVE_MINIMUM_MET: 'Mínimo descriptivo alcanzado',
    CONTROL_OUTCOMES_UNAVAILABLE: 'Sin resultados verificables para el control',
  };
  protected readonly purchaseSegments = {
    no_purchase: 'Sin compra pagada',
    first_purchase: 'Primera compra',
    returning: 'Compradores recurrentes',
  };
  protected readonly experimentTimingStatus = {
    WINDOW_OPEN: 'La ventana de medición sigue abierta.',
    INSUFFICIENT_SAMPLE: 'Muestra insuficiente en franjas comparables.',
    MIXED_CURRENCIES: 'Los ingresos observados usan monedas distintas.',
    NO_CLEAR_LEADER: 'Los resultados no distinguen una franja.',
  };

  protected formatExperimentHour(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }
  protected readonly metrics = signal<CampaignSimulationMetrics | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly requirements = signal<CampaignContentRequirements | null>(null);
  protected readonly contentError = signal('');
  protected readonly mediaLabels = { IMAGE: 'Imagen', VIDEO: 'Video', DOCUMENT: 'Documento' };
  protected readonly catalogError = signal('');
  protected readonly feedback = signal('');
  protected page = 1;
  protected confirmCancel = false;
  protected budget = '';
  protected scheduleEnabled = false;
  protected dailyLimit: number | null = null;
  protected batchSize: number | null = null;
  protected batchIntervalMinutes: number | null = null;
  protected recurrence: CampaignRecurrence | null = null;
  protected remainingOccurrences: number | null = 2;
  protected scheduleLocalDateTime = '';
  protected scheduleTimeZone = 'America/Lima';
  protected hours = [
    { label: 'Ventana de envío', start: '', end: '' },
    { label: 'Horario silencioso', start: '', end: '' },
  ];
  protected draft = { ...emptyDraft };
  protected editing: MarketingCampaign | null = null;
  protected dirty = true;
  protected agoBrief = '';
  protected readonly agoProposal = signal<ReturnType<typeof proposeCampaign> | null>(null);
  protected readonly agoTemplate = signal<{ senderId: string; template: WhatsAppMarketingTemplate } | null>(null);
  protected readonly objectives = [
    { id: 'GENERATE_SALES', label: 'Generar ventas' },
    { id: 'WIN_BACK_CUSTOMERS', label: 'Recuperar clientes' },
    { id: 'BUILD_LOYALTY', label: 'Fidelizar clientes' },
    { id: 'PROMOTE_PRODUCTS', label: 'Promocionar productos' },
    { id: 'ANNOUNCE_NEWS', label: 'Comunicar novedades' },
    { id: 'RECOVER_OPPORTUNITIES', label: 'Recuperar oportunidades' },
    { id: 'CUSTOM', label: 'Objetivo personalizado' },
  ] as const;

  protected objectiveLabel(objective: CampaignDraft['objective']) {
    return this.objectives.find(option => option.id === objective)?.label ?? 'Por definir';
  }

  protected async load(page = 1) {
    await this.run(async () => {
      const [campaigns, audiences, channels] = await Promise.all([
        this.api.campaigns(page),
        this.api.audiences(),
        this.messaging.listChannels(),
      ]);
      this.campaigns.set(campaigns);
      this.audiences.set(audiences);
      this.senders.set(channels.filter((channel) => channel.type === 'WHATSAPP'));
      this.page = page;
    }, 'No pudimos cargar las campañas y sus opciones.');
  }

  protected changed() {
    this.confirmCancel = false;
    this.dirty = true;
    this.feedback.set('');
    this.simulation.set(null);
  }

  protected async prepareAgoProposal() {
    if (!this.agoBrief.trim() || this.agoBrief.length > 1000) return;
    const proposal = proposeCampaign(this.agoBrief);
    this.agoProposal.set(proposal);
    this.agoTemplate.set(null);
    const senders = this.senders().filter((sender) => sender.healthStatus === 'CONNECTED' &&
      (!proposal.senderName || sender.displayName?.localeCompare(proposal.senderName, 'es', { sensitivity: 'base' }) === 0));
    if (senders.length !== 1) return;
    const sender = senders[0];
    await this.run(async () => {
      const catalog = await this.api.templateCatalog(sender.id);
      const eligible = catalog.templates.filter((template) =>
        template.status === 'APPROVED' && template.category === 'MARKETING' &&
        (!proposal.templateName || template.name.localeCompare(proposal.templateName, 'es', { sensitivity: 'base' }) === 0),
      );
      if (eligible.length !== 1) return;
      const template = eligible[0];
      const requirements = await this.api.campaignContentRequirements(sender.id, template.id);
      if (requirements.supported && this.agoProposal() === proposal) {
        this.agoTemplate.set({ senderId: sender.id, template });
      }
    }, 'No pudimos consultar el catálogo local para la propuesta.');
  }

  protected canApplyAgoProposal() {
    return !this.editing && !this.draft.name && !this.draft.description &&
      !this.draft.objective && !this.draft.senderId && !this.draft.audienceId &&
      !this.draft.templateId && !this.scheduleEnabled && !this.budget &&
      !this.draft.frequencyLimit;
  }

  protected agoAudience() {
    const name = this.agoProposal()?.description.match(/\baudiencia\s+["«]([^"»]+)["»]/i)?.[1];
    if (!name) return null;
    const matches = this.audiences().filter((audience) =>
      audience.name.localeCompare(name.trim(), 'es', { sensitivity: 'base' }) === 0,
    );
    return matches.length === 1 ? matches[0] : null;
  }

  protected async applyAgoProposal() {
    const proposal = this.agoProposal();
    if (!proposal || !this.canApplyAgoProposal()) return;
    const { name, objective, description, budget, localDateTime } = proposal;
    const suggestion = this.agoTemplate();
    this.draft = { ...this.draft, name, objective, description, audienceId: this.agoAudience()?.id ?? null };
    this.budget = budget;
    if (localDateTime) {
      this.scheduleEnabled = true;
      this.scheduleLocalDateTime = localDateTime;
      this.scheduleTimeZone = 'America/Lima';
    }
    this.agoProposal.set(null);
    this.agoTemplate.set(null);
    this.agoBrief = '';
    this.changed();
    if (suggestion) {
      await this.selectSender(suggestion.senderId);
      if (this.draft.senderId === suggestion.senderId && this.templates().some((template) =>
        template.id === suggestion.template.id && template.status === 'APPROVED' && template.category === 'MARKETING',
      )) await this.selectTemplate(suggestion.template.id);
    }
  }

  protected useSimulatedBudget(cents: number) {
    if (!this.editing || this.editing.status !== 'DRAFT' || this.editing.batchAnchor ||
      cents <= 0 || cents > 2147483647) return;
    this.budget = (cents / 100).toFixed(2);
    this.changed();
  }

  protected async selectSender(senderId: string | null) {
    this.draft.senderId = senderId;
    this.draft.templateId = null;
    if (this.draft.experiment) this.draft.experiment = null;
    this.resetContent();
    this.changed();
    await this.loadTemplates();
  }

  protected async edit(campaign: MarketingCampaign) {
    this.experimentControl.set(null);
    this.productsOpen.set(false);
    this.editing = campaign;
    this.confirmCancel = false;
    this.executions.set([]);
    this.experimentObservations.set(null);
    this.metrics.set(null);
    this.resetSchedule(campaign);
    this.resetBudget(campaign);
    const { name, description, objective, senderId, audienceId, templateId } = campaign;
    this.resetContent();
    this.draft = {
      name,
      description,
      objective,
      senderId,
      audienceId,
      templateId,
      ...(campaign.experimentTemplateId && {
        experiment: {
          templateId: campaign.experimentTemplateId,
          controlPercent: campaign.experimentControlPercent ?? 0,
          durationDays: campaign.experimentDurationDays ?? 7,
          primaryMetric: campaign.experimentPrimaryMetric ?? 'CONVERSIONS',
          secondaryMetric: campaign.experimentSecondaryMetric ?? null,
        },
      }),
      templateVariables: campaign.templateVariables ?? [],
      headerMediaFormat: campaign.headerMediaFormat ?? null,
      headerMediaUrl: campaign.headerMediaUrl ?? null,
      frequencyLimit: campaign.frequencyLimit ?? null,
    };
    this.simulation.set(null);
    this.feedback.set('');
    this.dirty = false;
    await this.loadTemplates();
    await this.loadContent();
    await this.loadExecutions(campaign.id);
  }

  protected reset() {
    this.experimentControl.set(null);
    this.productsOpen.set(false);
    this.editing = null;
    this.executions.set([]);
    this.experimentObservations.set(null);
    this.metrics.set(null);
    this.resetSchedule();
    this.resetBudget();
    this.resetContent();
    this.draft = { ...emptyDraft };
    this.templates.set([]);
    this.catalogError.set('');
    this.error.set('');
    this.changed();
  }

  protected async loadTemplates() {
    this.templates.set([]);
    this.catalogError.set('');
    const senderId = this.draft.senderId;
    if (!senderId) return;
    await this.run(
      async () => {
        this.templates.set((await this.api.templateCatalog(senderId)).templates);
      },
      'No pudimos consultar el catálogo local del emisor.',
      this.catalogError,
    );
  }

  protected async selectTemplate(templateId: string | null) {
    this.draft.templateId = templateId;
    if (!templateId || this.draft.experiment?.templateId === templateId) {
      if (this.draft.experiment) this.draft.experiment = null;
    }
    this.resetContent();
    this.changed();
    await this.loadContent();
  }

  protected selectExperimentTemplate(templateId: string | null) {
    this.draft.experiment = templateId
      ? {
          controlPercent: 0, durationDays: 7, primaryMetric: 'CONVERSIONS', secondaryMetric: null,
          ...this.draft.experiment, templateId,
        }
      : null;
    this.experimentControl.set(null);
    this.changed();
  }

  protected updateExperiment(fields: Partial<NonNullable<CampaignDraft['experiment']>>) {
    if (!this.draft.experiment) return;
    this.draft.experiment = { ...this.draft.experiment, ...fields };
    this.changed();
  }

  protected invalidExperiment() {
    const experiment = this.draft.experiment;
    return !!experiment && (!Number.isInteger(experiment.durationDays) ||
      experiment.durationDays < 1 || experiment.durationDays > 90 ||
      experiment.primaryMetric === experiment.secondaryMetric);
  }

  protected async loadContent() {
    const { senderId, templateId } = this.draft;
    if (!senderId || !templateId) return;
    await this.run(
      async () => {
        this.requirements.set(await this.api.campaignContentRequirements(senderId, templateId));
      },
      'No pudimos cargar los requisitos de la plantilla.',
      this.contentError,
    );
  }

  protected variableValue(key: string) {
    return this.draft.templateVariables.find((variable) => variable.key === key)?.value ?? '';
  }

  protected setVariable(key: string, value: string) {
    this.draft.templateVariables = this.draft.templateVariables.filter(
      (variable) => variable.key !== key,
    );
    if (value) this.draft.templateVariables.push({ key, value });
    this.changed();
  }

  protected setMediaUrl(value: string) {
    this.draft.headerMediaUrl = value || null;
    this.draft.headerMediaFormat = value ? (this.requirements()?.mediaFormat ?? null) : null;
    this.changed();
  }

  private resetContent() {
    this.requirements.set(null);
    this.contentError.set('');
    this.draft.templateVariables = [];
    this.draft.headerMediaFormat = null;
    this.draft.headerMediaUrl = null;
  }

  private resetSchedule(campaign?: MarketingCampaign) {
    this.scheduleEnabled = !!campaign?.scheduledAt;
    this.dailyLimit = campaign?.dailyLimit ?? null;
    this.batchSize = campaign?.batchSize ?? null;
    this.batchIntervalMinutes = campaign?.batchIntervalMinutes ?? null;
    this.recurrence = campaign?.recurrence ?? null;
    this.remainingOccurrences = campaign?.remainingOccurrences ?? 2;
    this.scheduleLocalDateTime = campaign?.scheduleLocalDateTime ?? '';
    this.scheduleTimeZone = campaign?.scheduleTimeZone ?? 'America/Lima';
    this.hours[0].start = campaign?.windowStart ?? '';
    this.hours[0].end = campaign?.windowEnd ?? '';
    this.hours[1].start = campaign?.quietStart ?? '';
    this.hours[1].end = campaign?.quietEnd ?? '';
  }

  protected budgetCents(): number | null | undefined {
    const value = this.budget.trim();
    if (!value) return null;
    const amount = /^(\d{1,8})(?:[.,](\d{1,2}))?$/u.exec(value);
    if (!amount) return undefined;
    const cents = Number(amount[1]) * 100 + Number((amount[2] ?? '').padEnd(2, '0'));
    return cents <= 2147483647 ? cents : undefined;
  }

  private resetBudget(campaign?: MarketingCampaign) {
    this.budget = campaign?.budgetCents == null ? '' : (campaign.budgetCents / 100).toFixed(2);
  }

  protected invalidBatch() {
    if (!this.scheduleEnabled) return false;
    const valid = (value: number | null, max: number) =>
      value === null || (Number.isInteger(value) && value >= 1 && value <= max);
    return (
      !valid(this.dailyLimit, 100000) ||
      !valid(this.batchSize, 1000) ||
      !valid(this.batchIntervalMinutes, 1440) ||
      (this.batchSize === null) !== (this.batchIntervalMinutes === null)
    );
  }

  protected invalidFrequency() {
    const limit = this.draft.frequencyLimit;
    return limit != null && (!Number.isInteger(limit) || limit < 1 || limit > 100);
  }

  protected invalidHours() {
    return (
      this.scheduleEnabled &&
      this.hours.some(({ start, end }) => (start || end) && (!start || !end || start === end))
    );
  }

  protected invalidRecurrence() {
    const count = this.remainingOccurrences;
    const min = this.editing?.remainingOccurrences === 1 ? 1 : 2;
    return (
      this.scheduleEnabled &&
      !!this.recurrence &&
      (count == null || !Number.isInteger(count) || count < min || count > 365)
    );
  }

  protected async save() {
    if (this.editing && (this.editing.status !== 'DRAFT' || this.editing.batchAnchor)) return;
    const budgetCents = this.budgetCents();
    if (
      budgetCents === undefined ||
      this.invalidFrequency() ||
      this.invalidBatch() ||
      this.invalidHours() ||
      this.invalidExperiment() ||
      this.invalidRecurrence()
    )
      return;
    await this.run(async () => {
      const [window, quietHours] = this.hours;
      const schedule = this.scheduleEnabled
        ? {
            localDateTime: this.scheduleLocalDateTime,
            timeZone: this.scheduleTimeZone.trim(),
            ...(this.dailyLimit && { dailyLimit: this.dailyLimit }),
            ...(this.batchSize && {
              batchSize: this.batchSize,
              batchIntervalMinutes: this.batchIntervalMinutes,
            }),
            ...(window.start && { window: { start: window.start, end: window.end } }),
            ...(quietHours.start && {
              quietHours: { start: quietHours.start, end: quietHours.end },
            }),
            ...(this.recurrence && {
              recurrence: this.recurrence,
              remainingOccurrences: this.remainingOccurrences,
            }),
          }
        : null;
      const saved = await this.api.saveCampaign(
        { ...this.draft, schedule, budgetCents },
        this.editing,
      );
      this.resetSchedule(saved);
      this.resetBudget(saved);
      this.editing = saved;
      this.dirty = false;
      this.simulation.set(null);
      this.feedback.set('Borrador guardado.');
      try {
        this.campaigns.set(await this.api.campaigns(1));
        this.page = 1;
      } catch {
        this.error.set('El borrador se guardó. Vuelve a cargar la lista de campañas.');
      }
    }, 'No pudimos guardar el borrador.');
  }

  protected async simulate() {
    const campaign = this.editing;
    if (!campaign || this.dirty) return;
    this.simulation.set(null);
    await this.run(async () => {
      const control = this.experimentControl();
      this.simulation.set(await (control === null
        ? this.api.simulateCampaign(campaign)
        : this.api.simulateCampaign(campaign, control)));
    }, 'No pudimos completar la validación simulada.');
  }

  private async loadMetrics(id: string) {
    this.metrics.set(null);
    if (!this.executions().length) return;
    try {
      this.metrics.set(await this.api.campaignSimulationMetrics(id));
    } catch {
      this.error.set('No pudimos cargar el resumen. Recarga las ejecuciones para volver a intentarlo.');
    }
  }

  protected async loadExecutions(id: string, refresh = false) {
    await this.run(async () => {
      this.experimentObservations.set(null);
      this.executions.set(await this.api.campaignSimulatedExecutions(id));
      await this.loadMetrics(id);
      if (refresh) {
        const current = await this.api.campaign(id);
        if (
          current.revision !== this.editing?.revision &&
          (this.dirty || this.executions()[0]?.result.nextSchedule?.revision !== current.revision)
        ) {
          this.error.set('La campaña cambió en otra sesión. Carga la lista y vuelve a abrirla.');
          return;
        }
        this.editing = current;
        this.campaigns.update(
          (rows) => rows?.map((row) => (row.id === current.id ? current : row)) ?? null,
        );
        if (!this.dirty) this.resetSchedule(current);
        this.simulation.set(null);
        this.feedback.set('');
      }
    }, 'No pudimos cargar el historial de ejecuciones simuladas.');
  }

  protected async loadExperimentObservations(revision: number) {
    const id = this.editing?.id;
    if (!id) return;
    await this.run(async () => {
      this.experimentObservations.set(null);
      const report = await this.api.campaignExperimentObservations(id, revision);
      if (this.editing?.id === id) this.experimentObservations.set(report);
    }, 'No pudimos consultar las métricas observadas del experimento.');
  }

  protected async controlSimulation(action: 'pause' | 'resume' | 'cancel' | 'retry') {
    const campaign = this.editing;
    if (!campaign?.scheduledAt || this.dirty || campaign.status === 'CANCELLED') return;
    await this.run(async () => {
      const updated = await this.api.controlCampaignSimulation(campaign, action);
      this.editing = updated;
      this.campaigns.update(
        (rows) => rows?.map((row) => (row.id === updated.id ? updated : row)) ?? null,
      );
      this.confirmCancel = false;
      this.simulation.set(null);
      this.feedback.set(
        action === 'pause'
          ? 'Programación pausada.'
          : action === 'resume'
            ? 'Programación reanudada.'
            : action === 'retry'
              ? 'Reintento puesto en cola. Recarga las ejecuciones para consultar el resultado.'
              : 'Programación cancelada.',
      );
    }, 'No pudimos actualizar la programación.');
  }

  protected async executeSimulation() {
    const campaign = this.editing;
    if (!campaign?.scheduledAt || campaign.status !== 'DRAFT' || this.dirty) return;
    await this.run(async () => {
      const execution = await this.api.executeCampaignSimulation(campaign);
      const next = execution.result.nextSchedule;
      this.editing = next
        ? {
            ...campaign,
            revision: next.revision,
            scheduledAt: next.scheduledAt,
            scheduleLocalDateTime: next.localDateTime,
            remainingOccurrences: next.remainingOccurrences,
            batchAnchor: next.batchAnchor,
            simulationJob: { revision: next.revision, status: 'PENDING' },
          }
        : {
            ...campaign,
            batchAnchor: null,
            simulationJob: { revision: execution.revision, status: 'COMPLETED' },
          };
      this.resetSchedule(this.editing);
      this.campaigns.update(
        (rows) => rows?.map((row) => (row.id === campaign.id ? this.editing! : row)) ?? null,
      );
      this.executions.update((rows) =>
        [execution, ...rows.filter((row) => row.revision !== execution.revision)].slice(0, 25),
      );
      await this.loadMetrics(campaign.id);
      this.simulation.set(null);
      this.feedback.set('');
    }, 'No pudimos ejecutar la simulación programada.');
  }

  private async run(action: () => Promise<void>, message: string, errors = this.error) {
    if (this.busy()) return;
    this.busy.set(true);
    errors.set('');
    try {
      await action();
    } catch (error) {
      const response: unknown = error instanceof HttpErrorResponse ? error.error : null;
      if (
        response &&
        typeof response === 'object' &&
        'code' in response &&
        typeof response.code === 'string' &&
        (response.code.startsWith('SCHEDULE_') || response.code === 'CAMPAIGN_NOT_DUE') &&
        'message' in response &&
        typeof response.message === 'string'
      ) {
        errors.set(response.message);
      } else {
        errors.set(
          error instanceof HttpErrorResponse && error.status === 409 && errors === this.error
            ? 'La campaña cambió en otra sesión. Carga la lista y vuelve a abrirla.'
            : message,
        );
      }
    } finally {
      this.busy.set(false);
    }
  }
}
