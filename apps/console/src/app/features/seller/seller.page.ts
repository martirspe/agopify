import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import {
  DsBannerComponent,
  DsButtonComponent,
  DsCheckboxComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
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
  DsNotifyDirective,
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
  imports: [DsToastComponent, DsNotifyDirective, DsPageFrameComponent, DsSaveBarComponent, DsSelectComponent, DsBannerComponent,
    DsMenuComponent, DsDisclosureComponent,
    ReactiveFormsModule,
    RouterLink,
    DsButtonComponent,
    DsCheckboxComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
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
  private readonly messagingApi = inject(MessagingApiService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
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
  private readonly newAgentNameInput = viewChild<ElementRef<HTMLInputElement>>('newAgentNameInput');
  /** Opt-in clone; default is a blank agent with schema defaults. */
  readonly newAgentCopy = signal(false);
  readonly agentBusy = signal(false);


  readonly playgroundOpen = signal(false);
  readonly analytics = signal<AgentAnalyticsDto | null>(null);
  readonly analyticsLoading = signal(false);
  readonly analyticsFailed = signal(false);
  private analyticsRequest = 0;
  readonly section = toSignal(
    this.route.paramMap.pipe(
      map((params) => asSellerSection(params.get('section')) ?? 'profile'),
    ),
    { initialValue: 'profile' as SellerSectionId },
  );

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    companyName: [''],
    companyDescription: [''],
    rulesText: [''],
    communicationStyle: [''],
    initialMessage: [''],
    useEmojis: [true],
    isActive: [true],
  });

  private readonly formValues = toSignal(
    this.form.valueChanges.pipe(
      startWith(this.form.getRawValue()),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  readonly activeSection = computed(
    () => this.sections.find(item => item.id === this.section()) ?? this.sections[0],
  );

  readonly welcomePreview = computed(() => {
    const { name, companyName, useEmojis } = this.formValues();
    return `¡Hola!${useEmojis ? ' 👋' : ''} Soy ${name.trim() || 'Ago'}, el asistente virtual de ${companyName.trim() || 'nuestra tienda'}.`;
  });

  readonly businessContextComplete = computed(() => {
    const { companyName, companyDescription } = this.formValues();
    return companyName.trim().length >= 2 && companyDescription.trim().length >= 20;
  });

  readonly qualityPercent = computed(() => {
    const quality = this.quality();
    return quality?.max ? Math.round(quality.score / quality.max * 100) : 0;
  });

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
      if (params.get('section') === 'advanced' && !this.loading() && !this.agentLoading() && this.agentId()) {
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
      const [agents, channels] = await Promise.all([
        this.api.list(),
        this.messagingApi.listChannels().catch(() => {
          this.channelsFailed.set(true);
          return [] as ChannelDto[];
        }),
      ]);
      this.agents.set(agents);
      this.channels.set(channels);
      const requested = this.route.snapshot.queryParamMap.get('agent');
      const target = agents.find((agent) => agent.id === requested) ?? agents[0];
      if (target) {
        await this.loadAgent(target.id);
      }
    } catch {
      this.loadFailed.set(true);
      this.errorMessage.set(
        'No pudimos cargar Ago. Revisa tu conexión e inténtalo de nuevo.',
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
    this.analyticsRequest++;
    this.analytics.set(null);
    this.analyticsLoading.set(false);
    this.analyticsFailed.set(false);
    try {
      const agent = await this.api.get(id);
      this.applyAgent(agent);
      if (this.section() === 'advanced') {
        void this.loadAnalytics();
      }
    } catch {
      this.agentLoadFailed.set(true);
      this.errorMessage.set('No pudimos cargar este agente. Inténtalo de nuevo.');
    } finally {
      this.agentLoading.set(false);
    }
  }

  async loadAnalytics(): Promise<void> {
    const id = this.agentId();
    if (!id || this.analyticsLoading()) return;
    const request = ++this.analyticsRequest;
    this.analyticsLoading.set(true);
    this.analyticsFailed.set(false);
    try {
      const report = await this.api.getAnalytics(id, 7);
      if (request === this.analyticsRequest) this.analytics.set(report);
    } catch {
      if (request === this.analyticsRequest) this.analyticsFailed.set(true);
    } finally {
      if (request === this.analyticsRequest) this.analyticsLoading.set(false);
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
    const section = asSellerSection((event.target as HTMLSelectElement).value);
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
      message: 'Hay cambios pendientes en este agente.',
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
  }

  toggleNewAgent(): void {
    this.newAgentOpen.update((open) => !open);
    this.newAgentName.set('');
    this.newAgentCopy.set(false);
    if (this.newAgentOpen()) {
      afterNextRender(() => this.newAgentNameInput()?.nativeElement.focus(), { injector: this.injector });
    }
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
      this.errorMessage.set('Ponle un nombre de al menos 2 letras al nuevo agente.');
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
      this.notifications.success(this.newAgentCopy() ? 'Agente duplicado' : 'Agente creado');
    } catch (error) {
      this.errorMessage.set(
        this.apiMessage(error) ?? 'No se pudo crear el agente. Inténtalo otra vez.',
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
      message: 'Sus canales pasarán a tu agente principal. Esta acción no se puede deshacer.',
      confirmLabel: 'Eliminar agente',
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
      this.errorMessage.set('No se pudo eliminar el agente.');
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
    if (this.channelsBusy() || this.agentLoading() || this.agentBusy()) return;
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

  async save(quiet = false): Promise<void> {
    if (this.saving() || this.agentLoading() || this.agentBusy()) return;
    const id = this.agentId();
    if (!id) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMessage.set('Revisa el nombre del agente antes de guardar.');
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
        initialMessage: values.initialMessage.trim(),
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
          'Agente actualizado',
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
      initialMessage: agent.initialMessage ?? '',
      useEmojis: agent.useEmojis ?? true,
      isActive: agent.isActive,
    });
  }
}
