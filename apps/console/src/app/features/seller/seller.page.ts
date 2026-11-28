import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import {
  DsButtonComponent,
  DsCheckboxComponent,
  DsLinkComponent,
  DsConfirmService,
  DsIconComponent,
  DsPageFrameComponent,
  DsPageHeaderComponent,
  DsSaveBarComponent,
  DsSelectComponent,
  DsMenuComponent,
  DsDisclosureComponent,
  DsToastComponent,
  DsToastService,
} from '@agopify/ui';
import { SellerIdentityComponent } from './seller-identity.component';
import { SellerPlaygroundComponent } from './seller-playground.component';
import {
  AgentsApiService,
  AgentAnalyticsDto,
  AgentQuality,
  SalesAgentDto,
  SalesAgentSummaryDto,
} from '../../core/api/agents-api.service';
import {
  KnowledgeApiService,
  KnowledgeFaqDto,
  KnowledgePolicyCatalogDto,
  KnowledgeTopic,
} from '../../core/api/knowledge-api.service';
import {
  ChannelDto,
  MessagingApiService,
} from '../../core/api/messaging-api.service';
import {
  SELLER_SECTIONS,
  SellerSectionId,
  asSellerSection,
} from './seller-config';


@Component({
  selector: 'app-seller-page',
  standalone: true,
  providers: [DsToastService],
  imports: [DsToastComponent, DsPageFrameComponent, DsSaveBarComponent, DsSelectComponent,
    DsMenuComponent, DsDisclosureComponent,
    ReactiveFormsModule,
    RouterLink,
    DsButtonComponent,
    DsCheckboxComponent,
    DsLinkComponent,
    DsIconComponent,
    DsPageHeaderComponent,
    SellerPlaygroundComponent,
    SellerIdentityComponent,
  ],
  templateUrl: './seller.page.html',
  styleUrl: './seller.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellerPage {
  private readonly notifications = inject(DsToastService);
  private readonly api = inject(AgentsApiService);
  private readonly knowledgeApi = inject(KnowledgeApiService);
  private readonly messagingApi = inject(MessagingApiService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = inject(DsConfirmService);

  readonly sections = SELLER_SECTIONS;

  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly agentLoadFailed = signal(false);
  readonly agentLoading = signal(false);
  readonly saving = signal(false);
  readonly dirty = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly quality = signal<AgentQuality | null>(null);

  readonly agents = signal<SalesAgentSummaryDto[]>([]);
  readonly agentId = signal<string | null>(null);
  readonly channels = signal<ChannelDto[]>([]);
  readonly channelsBusy = signal(false);
  readonly channelsFailed = signal(false);
  readonly newAgentOpen = signal(false);
  readonly newAgentName = signal('');
  /** Opt-in clone; default is a blank agent with schema defaults. */
  readonly newAgentCopy = signal(false);
  readonly agentBusy = signal(false);


  readonly faqs = signal<KnowledgeFaqDto[]>([]);
  readonly knowledgeBusy = signal(false);
  readonly importDraft = signal('');
  readonly faqQuestion = signal('');
  readonly faqAnswer = signal('');
  readonly faqTopic = signal<KnowledgeTopic>('GENERAL');
  readonly knowledgeFilter = signal<KnowledgeTopic | 'ALL'>('ALL');
  readonly policyCatalog = signal<KnowledgePolicyCatalogDto | null>(null);

  readonly playgroundOpen = signal(false);
  readonly analytics = signal<AgentAnalyticsDto | null>(null);
  readonly analyticsLoading = signal(false);
  readonly analyticsFailed = signal(false);
  readonly section = toSignal(
    this.route.paramMap.pipe(
      map((params) => asSellerSection(params.get('section')) ?? 'profile'),
    ),
    { initialValue: 'profile' as SellerSectionId },
  );

  readonly activeSection = computed(
    () => this.sections.find((item) => item.id === this.section()) ?? this.sections[0],
  );

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    companyName: [''],
    companyDescription: [''],
    rulesText: [''],
    communicationStyle: [''],
    isActive: [true],
  });

  private readonly formValues = toSignal(
    this.form.valueChanges.pipe(
      startWith(this.form.getRawValue()),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  readonly currentAgent = computed(
    () => this.agents().find((agent) => agent.id === this.agentId()) ?? null,
  );

  readonly assignedChannelCount = computed(() => {
    const agent = this.currentAgent();
    if (!agent) return 0;
    return this.channels().filter(channel => {
      const owner = this.channelOwner(channel);
      return owner ? owner.id === agent.id : agent.isPrimary;
    }).length;
  });

  readonly pendingSetup = computed(() => {
    const values = this.formValues();
    const tasks: { section: SellerSectionId; label: string; done: boolean }[] = [
      { section: 'profile', label: 'Describe qué vende tu negocio', done: values.companyName.trim().length >= 2 && values.companyDescription.trim().length >= 20 },
      { section: 'knowledge', label: 'Publica las políticas de tu negocio', done: this.publishedFaqCount() > 0 },
    ];
    return tasks.filter(task => !task.done);
  });

  readonly qualityPercent = computed(() => {
    const quality = this.quality();
    if (!quality || quality.max === 0) {
      return 0;
    }
    return Math.round((quality.score / quality.max) * 100);
  });

  readonly qualityLabel = computed(() => {
    const percent = this.qualityPercent();
    if (percent >= 100) return 'Configuración completa';
    if (percent >= 80) return 'Configuración avanzada';
    if (percent >= 50) return 'Buen avance';
    if (percent >= 25) return 'En configuración';
    return 'Empieza por lo esencial';
  });

  readonly publishedFaqCount = computed(
    () =>
      this.faqs().filter(
        (item) => item.isPublished && item.reviewStatus === 'APPROVED',
      ).length,
  );

  readonly draftFaqCount = computed(
    () => this.faqs().filter((item) => item.reviewStatus === 'DRAFT').length,
  );


  readonly filteredFaqs = computed(() => {
    const filter = this.knowledgeFilter();
    const list = this.faqs();
    return filter === 'ALL' ? list : list.filter((item) => item.topic === filter);
  });

  readonly knowledgeTopics = computed(() => {
    const fromApi = this.policyCatalog()?.topics;
    if (fromApi?.length) return fromApi;
    return [
      { id: 'GENERAL' as const, label: 'General', hint: '' },
      { id: 'SHIPPING' as const, label: 'Envíos', hint: '' },
      { id: 'RETURNS' as const, label: 'Cambios y devoluciones', hint: '' },
      { id: 'PAYMENTS' as const, label: 'Pagos', hint: '' },
      { id: 'HOURS' as const, label: 'Horarios', hint: '' },
      { id: 'ABOUT' as const, label: 'Sobre el negocio', hint: '' },
    ];
  });

  readonly missingPolicyTopics = computed(() => {
    const catalog = this.policyCatalog();
    if (!catalog) return [];
    const covered = new Set(
      this.faqs()
        .filter((item) => item.isPublished && item.reviewStatus === 'APPROVED')
        .map((item) => item.topic),
    );
    return catalog.topics.filter(
      (topic) => topic.id !== 'GENERAL' && !covered.has(topic.id),
    );
  });

  readonly missingPolicyLabels = computed(() =>
    this.missingPolicyTopics()
      .map((topic) => topic.label)
      .join(', '),
  );

  constructor() {
    void this.init();
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        if (!this.loading() && this.agentId() && params.get('playground') === '1' && !this.playgroundOpen()) {
          void this.openPlayground();
        }
        const requested = params.get('agent');
        if (!this.loading() && requested && requested !== this.agentId()) {
          void this.loadAgent(requested);
        }
      });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      if (params.get('section') === 'advanced' && !this.loading() && this.agentId()) {
        void this.loadAnalytics();
      }
    });
  }

  async init(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.channelsFailed.set(false);
    this.errorMessage.set(null);
    try {
      const [agents, faqs, channels, catalog] = await Promise.all([
        this.api.list(),
        this.knowledgeApi.listFaqs(),
        this.messagingApi.listChannels().catch(() => {
          this.channelsFailed.set(true);
          return [] as ChannelDto[];
        }),
        this.knowledgeApi.getPolicyCatalog().catch(() => null),
      ]);
      this.agents.set(agents);
      this.faqs.set(faqs);
      this.channels.set(channels);
      this.policyCatalog.set(catalog);
      const requested = this.route.snapshot.queryParamMap.get('agent');
      const target = agents.find((agent) => agent.id === requested) ?? agents[0];
      if (target) {
        await this.loadAgent(target.id);
      }
    } catch {
      this.loadFailed.set(true);
      this.errorMessage.set(
        'No pudimos cargar tu vendedor IA. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.loading.set(false);
      if (this.route.snapshot.queryParamMap.get('playground') === '1' && this.agentId()) void this.openPlayground();
    }
  }

  async loadAgent(id: string): Promise<void> {
    this.agentLoading.set(true);
    this.agentLoadFailed.set(false);
    this.errorMessage.set(null);
    this.analytics.set(null);
    try {
      const agent = await this.api.get(id);
      this.applyAgent(agent);
      if (this.section() === 'advanced') {
        void this.loadAnalytics();
      }
    } catch {
      this.agentLoadFailed.set(true);
      this.errorMessage.set('No pudimos cargar este vendedor. Inténtalo de nuevo.');
    } finally {
      this.agentLoading.set(false);
    }
  }

  async loadAnalytics(): Promise<void> {
    const id = this.agentId();
    if (!id || this.analyticsLoading()) return;
    this.analyticsLoading.set(true);
    this.analyticsFailed.set(false);
    try {
      this.analytics.set(await this.api.getAnalytics(id, 7));
    } catch {
      this.analytics.set(null);
      this.analyticsFailed.set(true);
    } finally {
      this.analyticsLoading.set(false);
    }
  }

  formatRate(value: number | null): string {
    if (value === null) return '—';
    return `${Math.round(value * 100)}%`;
  }

  formatLatency(value: number | null): string {
    if (value === null) return '—';
    return `${value} ms`;
  }

  async selectAgent(id: string): Promise<void> {
    if (this.saving() || this.agentBusy() || this.agentLoading()) return;
    if (id === this.agentId()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { agent: id },
      queryParamsHandling: 'merge',
    });
  }

  sectionQuery(): Record<string, string> {
    const id = this.agentId();
    return id ? { agent: id } : {};
  }

  navigateSection(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const section = asSellerSection(value);
    if (section) void this.router.navigate(['/seller', section], { queryParams: this.sectionQuery() });
  }

  canLeave(nextUrl?: string): boolean | Promise<boolean> {
    if (!this.dirty()) return true;
    if (nextUrl) {
      const destination = this.router.parseUrl(nextUrl);
      const segments = destination.root.children['primary']?.segments ?? [];
      const sameAgent = !destination.queryParams['agent'] || destination.queryParams['agent'] === this.agentId();
      if (segments.length === 2 && segments[0].path === 'seller' && asSellerSection(segments[1].path) && sameAgent) {
        return true;
      }
    }
    if (this.saving() || this.agentBusy()) return false;
    return this.confirmDialog.confirm({
      title: '¿Salir sin guardar?',
      message: 'Hay cambios pendientes en este vendedor.',
      confirmLabel: 'Descartar cambios',
      cancelLabel: 'Seguir editando',
      tone: 'danger',
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.saving()) event.preventDefault();
  }

  channelStatus(channel: ChannelDto): string {
    return { CONNECTED: 'Conectado', DEGRADED: 'Requiere atención', DISCONNECTED: 'Desconectado', PENDING: 'Conexión pendiente' }[channel.healthStatus];
  }

  async retryChannels(): Promise<void> {
    if (this.channelsBusy()) return;
    this.channelsBusy.set(true);
    try {
      this.channels.set(await this.messagingApi.listChannels());
      this.channelsFailed.set(false);
    } catch {
      this.channelsFailed.set(true);
    } finally {
      this.channelsBusy.set(false);
    }
  }

  markDirty(): void {
    this.dirty.set(true);
    this.notifications.clear();
    this.quality.set(this.estimateQuality(this.form.getRawValue()));
  }

  toggleNewAgent(): void {
    this.newAgentOpen.update((open) => !open);
    this.newAgentName.set('');
    this.newAgentCopy.set(false);
  }

  onNewAgentName(value: string): void {
    this.newAgentName.set(value);
  }

  onNewAgentCopy(value: boolean): void {
    this.newAgentCopy.set(value);
  }

  async createAgent(): Promise<void> {
    if (this.agentBusy()) return;
    if (!(await this.canLeave()) || this.agentBusy()) return;
    const name = this.newAgentName().trim();
    if (name.length < 2) {
      this.errorMessage.set('Ponle un nombre de al menos 2 letras al nuevo vendedor.');
      return;
    }
    this.agentBusy.set(true);
    this.errorMessage.set(null);
    try {
      const created = await this.api.create({
        name,
        copyFromId: this.newAgentCopy() ? (this.agentId() ?? undefined) : undefined,
      });
      this.agents.set(await this.api.list());
      this.newAgentOpen.set(false);
      this.dirty.set(false);
      await this.router.navigate(['/seller', 'profile'], {
        queryParams: { agent: created.id },
      });
      this.notifications.success(this.newAgentCopy() ? 'Vendedor duplicado' : 'Vendedor creado');
    } catch (error) {
      this.errorMessage.set(
        this.apiMessage(error) ?? 'No se pudo crear el vendedor. Inténtalo otra vez.',
      );
    } finally {
      this.agentBusy.set(false);
    }
  }

  async deleteAgent(): Promise<void> {
    const agent = this.currentAgent();
    if (!agent || agent.isPrimary) return;
    const confirmed = await this.confirmDialog.confirm({
      title: `¿Eliminar a ${agent.name}?`,
      message: 'Sus canales pasarán a tu vendedor principal. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar vendedor',
      tone: 'danger',
    });
    if (!confirmed) return;
    this.agentBusy.set(true);
    try {
      await this.api.remove(agent.id);
      const agents = await this.api.list();
      this.agents.set(agents);
      this.dirty.set(false);
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { agent: agents[0]?.id },
      });
      this.notifications.success(`${agent.name} fue eliminado.`);
    } catch {
      this.errorMessage.set('No se pudo eliminar el vendedor.');
    } finally {
      this.agentBusy.set(false);
    }
  }

  channelOwner(channel: ChannelDto): SalesAgentSummaryDto | null {
    return this.agents().find((agent) => agent.channelIds.includes(channel.id)) ?? null;
  }

  isChannelAssigned(channel: ChannelDto): boolean {
    return this.currentAgent()?.channelIds.includes(channel.id) ?? false;
  }

  channelLabel(channel: ChannelDto): string {
    const type = channel.type === 'WHATSAPP' ? 'WhatsApp' : 'Instagram';
    return channel.displayName ? `${type} · ${channel.displayName}` : type;
  }

  async toggleChannel(channel: ChannelDto): Promise<void> {
    const agent = this.currentAgent();
    if (!agent) return;
    const next = this.isChannelAssigned(channel)
      ? agent.channelIds.filter((id) => id !== channel.id)
      : [...agent.channelIds, channel.id];
    this.channelsBusy.set(true);
    this.errorMessage.set(null);
    try {
      await this.api.assignChannels(agent.id, next);
      this.agents.set(await this.api.list());
      this.notifications.success('Canales actualizados. Aplica desde el próximo mensaje.');
    } catch {
      this.errorMessage.set('No se pudieron actualizar los canales.');
    } finally {
      this.channelsBusy.set(false);
    }
  }

  async openPlayground(): Promise<void> {
    if (this.loading() || this.loadFailed() || this.agentLoading() || this.agentLoadFailed() || this.saving() || this.agentBusy() || !this.agentId()) return;
    if (this.dirty()) {
      await this.save(true);
      if (this.dirty()) return;
    }
    this.playgroundOpen.set(true);
  }

  closePlayground(): void {
    this.playgroundOpen.set(false);
  }

  onFaqQuestion(value: string): void {
    this.faqQuestion.set(value);
  }

  onFaqTopic(value: string): void {
    if (
      value === 'GENERAL' ||
      value === 'SHIPPING' ||
      value === 'RETURNS' ||
      value === 'PAYMENTS' ||
      value === 'HOURS' ||
      value === 'ABOUT'
    ) {
      this.faqTopic.set(value);
    }
  }

  setKnowledgeFilter(value: string): void {
    if (value === 'ALL') {
      this.knowledgeFilter.set('ALL');
      return;
    }
    if (
      value === 'GENERAL' ||
      value === 'SHIPPING' ||
      value === 'RETURNS' ||
      value === 'PAYMENTS' ||
      value === 'HOURS' ||
      value === 'ABOUT'
    ) {
      this.knowledgeFilter.set(value);
    }
  }

  topicLabel(topic: string): string {
    return (
      this.knowledgeTopics().find((item) => item.id === topic)?.label ?? 'General'
    );
  }

  onFaqAnswer(value: string): void {
    this.faqAnswer.set(value);
  }

  onImportDraft(value: string): void {
    this.importDraft.set(value);
  }

  async addFaq(): Promise<void> {
    const question = this.faqQuestion().trim();
    const answer = this.faqAnswer().trim();
    if (question.length < 4 || answer.length < 4) {
      this.errorMessage.set('La pregunta frecuente necesita pregunta y respuesta claras.');
      return;
    }
    this.knowledgeBusy.set(true);
    this.errorMessage.set(null);
    try {
      const created = await this.knowledgeApi.createFaq({
        question,
        answer,
        topic: this.faqTopic(),
      });
      this.faqs.update((list) => [created, ...list]);
      this.faqQuestion.set('');
      this.faqAnswer.set('');
      this.notifications.success('Entrada publicada. Tus vendedores ya pueden usarla.');
      await this.refreshQuality();
    } catch {
      this.errorMessage.set('No se pudo guardar la pregunta frecuente.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async approveFaq(faq: KnowledgeFaqDto): Promise<void> {
    this.knowledgeBusy.set(true);
    try {
      const updated = await this.knowledgeApi.approveFaq(faq.id);
      this.faqs.update((list) =>
        list.map((item) => (item.id === faq.id ? updated : item)),
      );
      this.notifications.success('Pregunta aprobada y publicada.');
      await this.refreshQuality();
    } catch {
      this.errorMessage.set('No se pudo aprobar la pregunta frecuente.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async deleteFaq(faq: KnowledgeFaqDto): Promise<void> {
    this.knowledgeBusy.set(true);
    try {
      await this.knowledgeApi.deleteFaq(faq.id);
      this.faqs.update((list) => list.filter((item) => item.id !== faq.id));
      await this.refreshQuality();
    } catch {
      this.errorMessage.set('No se pudo eliminar la pregunta frecuente.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async applySuggestedPolicies(): Promise<void> {
    const missing = this.missingPolicyTopics().map((item) => item.id);
    if (!missing.length) {
      this.notifications.success(
        'Ya tienes al menos una entrada publicada en cada tema clave.',
      );
      return;
    }
    this.knowledgeBusy.set(true);
    this.errorMessage.set(null);
    try {
      const result = await this.knowledgeApi.applyPolicyTemplates(missing);
      if (!result.created.length) {
        this.notifications.success(
          'Las plantillas de esos temas ya estaban en tu base.',
        );
        return;
      }
      this.faqs.update((list) => [...result.created, ...list]);
      this.notifications.success(
        result.created.length === 1 ? 'Política sugerida añadida' : `${result.created.length} políticas sugeridas añadidas`,
      );
      await this.refreshQuality();
    } catch {
      this.errorMessage.set('No se pudieron añadir las políticas sugeridas.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async importFaqs(): Promise<void> {
    const rawText = this.importDraft().trim();
    if (rawText.length < 8) {
      this.errorMessage.set('Pega al menos un bloque pregunta/respuesta.');
      return;
    }
    this.knowledgeBusy.set(true);
    this.errorMessage.set(null);
    try {
      const result = await this.knowledgeApi.importPaste(
        rawText,
        this.faqTopic(),
      );
      if (result.skipped || !result.created.length) {
        this.errorMessage.set(
          'No detectamos preguntas. Usa bloques separados o líneas Q:/A:.',
        );
        return;
      }
      this.faqs.update((list) => [...result.created, ...list]);
      this.importDraft.set('');
      this.notifications.success(
        result.created.length === 1 ? 'Borrador importado para revisión' : `${result.created.length} borradores importados para revisión`,
      );
      await this.refreshQuality();
    } catch {
      this.errorMessage.set('No se pudo importar el texto.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async save(quiet = false): Promise<void> {
    if (this.saving() || this.agentLoading() || this.agentBusy()) return;
    const id = this.agentId();
    if (!id) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('Revisa el nombre del vendedor antes de guardar.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);
    if (!quiet) {
      this.notifications.clear();
    }

    try {
      const values = this.form.getRawValue();
      const updated = await this.api.update(id, {
        ...values,
        companyName: values.companyName.trim(),
        companyDescription: values.companyDescription.trim(),
        rulesText: values.rulesText.trim(),
        communicationStyle: values.communicationStyle.trim(),
      });
      this.applyAgent(updated);
      this.agents.update((list) =>
        list.map((agent) =>
          agent.id === updated.id
            ? { ...agent, name: updated.name, isActive: updated.isActive, promptMode: updated.promptMode }
            : agent,
        ),
      );
      if (!quiet) {
        this.notifications.success(
          'Vendedor actualizado',
          'Los cambios se aplican desde el próximo mensaje.',
        );
      }
    } catch {
      this.errorMessage.set(
        'No se pudo guardar. Verifica los campos e inténtalo otra vez.',
      );
    } finally {
      this.saving.set(false);
    }
  }

  private applyAgent(agent: SalesAgentDto): void {
    this.savedAgent = agent;
    this.agentId.set(agent.id);
    this.patchForm(agent);
    this.quality.set(agent.quality);
    this.dirty.set(false);
  }

  private savedAgent: SalesAgentDto | null = null;

  discardChanges(): void {
    if (this.saving() || !this.savedAgent) return;
    this.applyAgent(this.savedAgent);
    this.errorMessage.set(null);
    this.notifications.clear();
  }

  private async refreshQuality(): Promise<void> {
    const id = this.agentId();
    try {
      if (!id) throw new Error('no agent');
      const agent = await this.api.get(id);
      this.quality.set(agent.quality);
    } catch {
      this.quality.set(this.estimateQuality(this.form.getRawValue()));
    }
  }

  private apiMessage(error: unknown): string | null {
    const message = (error as { error?: { message?: unknown } })?.error?.message;
    return typeof message === 'string' ? message : null;
  }

  private patchForm(agent: SalesAgentDto): void {
    this.form.reset({
      name: agent.name,
      companyName: agent.companyName ?? '',
      companyDescription: agent.companyDescription ?? '',
      rulesText: agent.rulesText ?? '',
      communicationStyle: agent.communicationStyle ?? '',
      isActive: agent.isActive,
    });
  }

  private estimateQuality(
    values: ReturnType<typeof this.form.getRawValue>,
  ): AgentQuality {
    const checks: Array<{ ok: boolean; points: number; hint: string }> = [
      { ok: values.name.trim().length >= 2, points: 20, hint: 'Ponle un nombre memorable al vendedor' },
      { ok: values.companyName.trim().length >= 2, points: 15, hint: 'Indica el nombre del negocio' },
      { ok: values.companyDescription.trim().length >= 20, points: 40, hint: 'Describe qué vende el negocio' },
      { ok: this.publishedFaqCount() > 0, points: 25, hint: 'Publica al menos 1 FAQ aprobada para políticas reales' },
    ];

    const completed = checks.filter((item) => item.ok);
    const missing = checks
      .filter((item) => !item.ok)
      .map((item) => item.hint);
    if (this.draftFaqCount() > 0) {
      missing.unshift(
        `Revisa ${this.draftFaqCount()} FAQ${this.draftFaqCount() === 1 ? '' : 's'} en borrador (import)`,
      );
    }

    return {
      score: Math.min(
        completed.reduce((sum, item) => sum + item.points, 0),
        100,
      ),
      max: 100,
      completedFields: completed.length,
      totalFields: checks.length,
      missingHints: missing.slice(0, 4),
    };
  }
}
