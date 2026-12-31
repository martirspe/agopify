import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DsBannerComponent, DsSelectComponent, DsButtonComponent, DsEmptyStateComponent, DsFormSectionComponent, DsLinkComponent, DsPageFrameComponent, DsPageHeaderComponent } from '@agopify/ui';
import { MarketingApiService, type MarketingControls, type MarketingOverview, type WhatsAppMessageMetrics, type WhatsAppTemplateCatalog } from '../../core/api/marketing-api.service';
import { MessagingApiService, type ChannelDto } from '../../core/api/messaging-api.service';
import { MarketingAudiencesComponent } from './marketing-audiences.component';
import { MarketingTemplateDraftsComponent } from './marketing-template-drafts.component';

import { MarketingCampaignsComponent } from './marketing-campaigns.component';
import { MarketingAutomationsComponent } from './marketing-automations.component';
import { MarketingDashboardComponent } from './marketing-dashboard.component';
import { AgoFollowUpComponent } from './ago-follow-up.component';
import { qualityInsights, senderInsights } from './ago-campaign-insights';

const TEMPLATE_PAGE_SIZE = 20;
const templateCollator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

function normalizeTemplateQuery(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\s]+/g, ' ').trim();
}

@Component({
  selector: 'app-marketing',
  host: { class: 'ds-page-frame-host' },
  imports: [DsBannerComponent, DsSelectComponent, DatePipe, PercentPipe, RouterLink, DsButtonComponent, DsEmptyStateComponent, DsFormSectionComponent, DsLinkComponent, DsPageFrameComponent, DsPageHeaderComponent, MarketingTemplateDraftsComponent, MarketingAudiencesComponent, MarketingCampaignsComponent, MarketingAutomationsComponent, MarketingDashboardComponent, AgoFollowUpComponent],
  templateUrl: './marketing.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingPage {
  protected readonly automationsOpen = signal(false);
  private readonly api = inject(MarketingApiService);
  private readonly messaging = inject(MessagingApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly overview = signal<MarketingOverview | 'loading' | 'error' | 'forbidden'>('loading');
  protected readonly senders = signal<ChannelDto[] | null>(null);
  protected readonly senderId = signal('');
  protected readonly messageMetrics = signal<WhatsAppMessageMetrics | 'loading' | 'error' | null>(null);
  protected readonly senderInsights = senderInsights;
  protected readonly qualityInsights = qualityInsights;
  protected readonly controls = signal<MarketingControls | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly feedback = signal('');
  protected readonly catalog = signal<WhatsAppTemplateCatalog | null>(null);
  protected readonly catalogOperation = signal<'loading' | 'syncing' | null>(null);
  protected readonly catalogError = signal('');
  protected readonly catalogFeedback = signal('');
  protected readonly templateQuery = computed(() => this.queryParams().get('templateQuery') ?? '');
  protected readonly templateStatus = computed(() => this.queryParams().get('templateStatus') ?? '');
  protected readonly templateCategory = computed(() => this.queryParams().get('templateCategory') ?? '');
  protected readonly templateOrder = computed(() =>
    this.queryParams().get('templateOrder') === 'desc' ? 'desc' : 'asc',
  );
  protected readonly templateStatuses = computed(() => this.templateFilterOptions('status', this.templateStatus()));
  protected readonly templateCategories = computed(() => this.templateFilterOptions('category', this.templateCategory()));
  protected readonly filteredTemplates = computed(() => {
    const words = normalizeTemplateQuery(this.templateQuery()).split(' ').filter(Boolean);
    const status = this.templateStatus();
    const category = this.templateCategory();
    const direction = this.templateOrder() === 'desc' ? -1 : 1;
    return (this.catalog()?.templates ?? []).filter(template => {
      if (status && template.status !== status) return false;
      if (category && template.category !== category) return false;
      const name = normalizeTemplateQuery(template.name);
      return words.every(word => name.includes(word));
    }).sort((a, b) =>
      direction * templateCollator.compare(a.name, b.name) ||
      templateCollator.compare(a.language, b.language) ||
      templateCollator.compare(a.id, b.id),
    );
  });
  protected readonly visibleTemplateCount = linkedSignal({
    source: this.filteredTemplates,
    computation: () => TEMPLATE_PAGE_SIZE,
  });
  protected readonly templateStatusLabels: Record<string, string> = {
    APPROVED: 'Aprobada', PENDING: 'En revisión', REJECTED: 'Rechazada',
    PAUSED: 'En pausa', DISABLED: 'Deshabilitada', IN_APPEAL: 'En apelación',
    PENDING_DELETION: 'Pendiente de eliminación', DELETED: 'Eliminada',
    LIMIT_EXCEEDED: 'Límite superado', ARCHIVED: 'Archivada',
  };
  protected readonly templateCategoryLabels: Record<string, string> = {
    MARKETING: 'Marketing', UTILITY: 'Utilidad', AUTHENTICATION: 'Autenticación',
  };
  protected readonly templateQualityLabels: Record<string, string> = {
    GREEN: 'Alta', YELLOW: 'Media', RED: 'Baja', UNKNOWN: 'Sin calificación',
  };
  protected readonly blockerLabels: Record<string, string> = {
    WHATSAPP_DISABLED: 'Marketing por WhatsApp está desactivado en la plataforma.',
    TENANT_PAUSED: 'El comercio está en pausa.',
    SENDER_PAUSED: 'El emisor está en pausa.',
    TENANT_SUSPENDED: 'El comercio está suspendido.',
    SENDER_UNAVAILABLE: 'El emisor no figura como conectado.',
  };

  constructor() {
    void this.load();
  }

  protected async load() {
    this.overview.set('loading');
    try {
      this.overview.set(await this.api.overview());
    } catch (error) {
      this.overview.set(error instanceof HttpErrorResponse && error.status === 403 ? 'forbidden' : 'error');
    }
  }

  protected async loadSenders() {
    this.busy.set(true);
    this.error.set('');
    try {
      this.senders.set((await this.messaging.listChannels()).filter(channel => channel.type === 'WHATSAPP'));
    } catch {
      this.error.set('No pudimos cargar los emisores. Inténtalo de nuevo.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async selectSender(channelId: string) {
    if (this.busy() || this.catalogOperation()) return;
    this.senderId.set(channelId);
    this.messageMetrics.set(null);
    this.controls.set(null);
    this.feedback.set('');
    this.error.set('');
    this.catalog.set(null);
    this.catalogError.set('');
    this.catalogFeedback.set('');
    if (!channelId) return;
    await Promise.all([this.loadControls(channelId), this.loadCatalog()]);
  }

  protected async loadMessageMetrics() {
    const channelId = this.senderId();
    if (!channelId || this.messageMetrics() === 'loading') return;
    this.messageMetrics.set('loading');
    try {
      this.messageMetrics.set(await this.api.messageMetrics(channelId));
    } catch {
      this.messageMetrics.set('error');
    }
  }

  protected async loadCatalog(sync = false) {
    const channelId = this.senderId();
    if (!channelId || this.catalogOperation()) return;
    this.catalogOperation.set(sync ? 'syncing' : 'loading');
    this.catalogError.set('');
    this.catalogFeedback.set('');
    try {
      const catalog = sync
        ? await this.api.syncTemplateCatalog(channelId)
        : await this.api.templateCatalog(channelId);
      this.catalog.set(catalog);
      if (sync) this.catalogFeedback.set('Catálogo actualizado.');
    } catch (error) {
      this.catalogError.set(this.catalogErrorMessage(error, sync));
    } finally {
      this.catalogOperation.set(null);
    }
  }

  protected showMoreTemplates() {
    this.visibleTemplateCount.update(count => count + TEMPLATE_PAGE_SIZE);
  }

  protected updateTemplateParam(
    name: 'templateQuery' | 'templateStatus' | 'templateCategory' | 'templateOrder',
    value: string,
  ) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [name]: value || null },
      queryParamsHandling: 'merge',
      replaceUrl: name === 'templateQuery',
    });
  }

  protected clearTemplateFilters() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { templateQuery: null, templateStatus: null, templateCategory: null },
      queryParamsHandling: 'merge',
    });
  }

  private templateFilterOptions(field: 'status' | 'category', selected: string) {
    const labels = field === 'status' ? this.templateStatusLabels : this.templateCategoryLabels;
    const values = new Set(this.catalog()?.templates.map(template => template[field]));
    if (selected) values.add(selected);
    return [...values].map(value => ({ value, label: labels[value] || value }))
      .sort((a, b) => templateCollator.compare(a.label, b.label));
  }

  private catalogErrorMessage(error: unknown, sync: boolean) {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 409) return 'Conecta este emisor a una cuenta de WhatsApp para consultar sus plantillas.';
      if (error.status === 403) return 'Tu cuenta no tiene acceso al catálogo de plantillas.';
      if (error.status === 429) return 'Alcanzaste el límite de sincronizaciones. Inténtalo más tarde.';
    }
    return sync
      ? 'No pudimos sincronizar las plantillas. Inténtalo de nuevo.'
      : 'No pudimos cargar las plantillas. Inténtalo de nuevo.';
  }

  protected async loadControls(channelId: string) {
    this.error.set('');
    this.busy.set(true);
    try {
      this.controls.set(await this.api.controls(channelId));
    } catch {
      this.error.set('No pudimos consultar las pausas.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async setPaused(paused: boolean, scope: 'tenant' | 'sender') {
    if (this.busy() || !this.controls()) return;
    const senderId = this.senderId();
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    try {
      await this.api.setPaused(paused, scope === 'sender' ? senderId : undefined);
      this.feedback.set('Pausa actualizada. Los envíos siguen desactivados.');
    } catch {
      this.error.set('No pudimos confirmar el cambio de pausa.');
    }
    try {
      this.controls.set(await this.api.controls(senderId));
    } catch {
      this.controls.set(null);
      this.error.update(error => error || 'No pudimos consultar las pausas actualizadas.');
    } finally {
      this.busy.set(false);
    }
  }
}
