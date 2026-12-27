import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { isLowStock } from '../../core/api/inventory-stock';
import { CommerceIntegrationsApiService } from '../../core/api/commerce-integrations-api.service';
import { HttpErrorResponse } from '@angular/common/http';
import { CurrencyPipe } from '@angular/common';
import { MetricsApiService, type MetricsSummary } from '../../core/api/metrics-api.service';
import { firstValueFrom } from 'rxjs';
import { DsButtonComponent, DsIconComponent, DsLinkComponent, type DsIconName } from '@agopify/ui';
import { AccountApiService } from '../../core/api/account-api.service';
import { AgentsApiService } from '../../core/api/agents-api.service';
import { BillingApiService, type PlanUsage } from '../../core/api/billing-api.service';
import { CatalogApiService, type ProductDto } from '../../core/api/catalog-api.service';
import { TenantsApiService, type BusinessSetup } from '../../core/api/tenants-api.service';
import { IntegrationsApiService } from '../../core/api/integrations-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { OrdersApiService, type OrderDto } from '../../core/api/orders-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { ShippingApiService } from '../../core/api/shipping-api.service';
import { StoreApiService } from '../../core/api/store-api.service';
import { environment } from '../../../environments/environment';
import { ConsoleAssistantLayoutService } from '../../layout/console-assistant-layout.service';
import { ConsoleDictationSession } from './console-dictation';
import { ASSISTANT_CHAT_MENU_ITEMS, AssistantComposer } from './assistant-composer';

type ChecklistItemId =
  | 'product'
  | 'theme'
  | 'payments'
  | 'domain'
  | 'shipping'
  | 'seller'
  | 'channel'
  | 'chat'
  | 'appointment'
  | 'booking'
  | 'order';

type ChecklistItem = {
  id: ChecklistItemId;
  title: string;
  body: string;
  done: boolean;
  cta: string;
  link: string;
  queryParams?: { nuevo: string } | { kind: string; status: string };
  icon: DsIconName;
};

const OFFER_PATHS = {
  PRODUCT: {
    label: 'Producto físico', title: 'Agrega tu primer producto físico',
    body: 'Crea la ficha y define si llevarás un control de stock.',
    cta: 'Agregar producto', icon: 'package', kindParam: 'fisico', filter: 'products',
    prompt: 'Ayúdame a preparar el borrador de mi primer producto físico. Pregúntame qué vendo y guíame con el precio, el stock y la entrega.',
  },
  DIGITAL: {
    label: 'Producto digital', title: 'Agrega tu primer producto digital',
    body: 'Define el precio y el enlace privado que recibirá el comprador después del pago.',
    cta: 'Agregar producto digital', icon: 'fileText', kindParam: 'digital', filter: 'digital',
    prompt: 'Ayúdame a preparar el borrador de mi primer producto digital. Guíame para configurar el acceso después del pago.',
  },
  SERVICE: {
    label: 'Servicio', title: 'Agrega tu primer servicio',
    body: 'Define qué incluye y su precio. Para recibir reservas, indica su duración y publícalo en WhatsApp.',
    cta: 'Agregar servicio', icon: 'calendar', kindParam: 'servicio', filter: 'services',
    prompt: 'Ayúdame a preparar el borrador de mi primer servicio. Pregúntame qué incluye y si atiendo con cita.',
  },
} as const;

const PAID_ORDER_STATUSES = new Set<OrderDto['status']>(['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED']);

@Component({
  selector: 'app-get-started-page',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, DsButtonComponent, DsIconComponent, DsLinkComponent, AssistantComposer],
  templateUrl: './get-started.page.html',
  styleUrl: './get-started.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GetStartedPage implements OnInit {
  private readonly agoSource = inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap.get('ago');
  private readonly startOptions = [
    { source: 'integration', label: 'Conectar mi tienda e importar productos', link: '/commerce-integrations' },
    { source: 'import', label: 'Preparar mi carpeta de importación', link: '/products/import' },
    { source: 'manual', label: 'Añadir mi primer producto', link: '/products' },
  ];
  readonly agoStart = computed(() =>
    this.canAddProduct() ? this.startOptions.find(step => step.source === this.agoSource) : undefined,
  );
  private readonly agents = inject(AgentsApiService);
  private readonly catalog = inject(CatalogApiService);
  private readonly metrics = inject(MetricsApiService);
  private readonly commerceIntegrations = inject(CommerceIntegrationsApiService);
  private readonly messaging = inject(MessagingApiService);
  private readonly orders = inject(OrdersApiService);
  private readonly account = inject(AccountApiService);
  private readonly tenants = inject(TenantsApiService);
  private readonly billing = inject(BillingApiService);
  private readonly storeApi = inject(StoreApiService);
  private readonly paymentsApi = inject(PaymentsApiService);
  private readonly shippingApi = inject(ShippingApiService);
  private readonly integrationsApi = inject(IntegrationsApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly assistant = inject(ConsoleAssistantLayoutService);
  private readonly homeDictation = new ConsoleDictationSession();
  private readonly usage = signal<PlanUsage | null>(null);
  readonly canStartConversation = computed(() => {
    const usage = this.usage();
    return !!usage && usage.planStatus !== 'EXPIRED' && !usage.conversationAtLimit;
  });
  private readonly canAddProduct = computed(() => {
    const usage = this.usage();
    return !!usage && usage.planStatus !== 'EXPIRED' && !usage.productAtLimit;
  });

  readonly homeDictating = this.homeDictation.active;
  readonly homeDictationSupported = this.homeDictation.supported;
  readonly homeDictationError = this.homeDictation.error;

  readonly onboardingUrl = environment.onboardingUrl;
  readonly loading = signal(true);
  readonly inventoryAttention = signal<number | 'loading' | 'error'>('loading');
  readonly integrationAttention = signal<number | 'loading' | 'error'>('loading');
  readonly agoResults = signal<{ status: 'loading' | 'error' | 'ready'; summary?: MetricsSummary }>({ status: 'loading' });
  readonly errorMessage = signal<string | null>(null);
  readonly agentReady = signal(false);
  readonly hasProduct = signal(false);
  readonly businessSetup = signal<BusinessSetup | null>(null);
  private readonly products = signal<ProductDto[]>([]);
  private readonly ordersForSetup = signal<OrderDto[]>([]);
  readonly conversationTasks = signal<{ unattended: number | null; readyToBuy: number | null } | null>(null);
  readonly recentOrderTasks = computed(() => [
    { status: 'PAID', label: 'Pagados por atender' },
    { status: 'PENDING_PAYMENT', label: 'Con pago pendiente' },
    { status: 'FULFILLING', label: 'En preparación o agendados' },
  ].map(task => ({ ...task, count: this.ordersForSetup().filter(order => order.status === task.status).length }))
    .filter(task => task.count > 0));
  readonly attentionItems = computed(() => {
    const conversations = this.conversationTasks();
    return [
      ...this.recentOrderTasks().map(task => ({
        label: 'Pedidos · ' + task.label.toLowerCase(),
        count: task.count,
        link: '/orders',
        queryParams: { tab: 'all', status: task.status },
      })),
      { label: 'Conversaciones sin atender', count: conversations?.unattended, link: '/messages', queryParams: { unattended: '1' } },
      { label: 'Conversaciones listas para comprar', count: conversations?.readyToBuy, link: '/messages', queryParams: { readyToBuy: '1' } },
      { label: 'Productos o variantes con stock bajo', count: this.inventoryAttention(), link: '/inventory', queryParams: { stock: 'low', sort: 'available' } },
      { label: 'Integraciones comerciales por revisar', count: this.integrationAttention(), link: '/commerce-integrations', queryParams: {} },
    ].filter(item => typeof item.count === 'number' && item.count > 0)
      .map(item => ({ ...item, count: item.link === '/messages' && item.count === 100 ? '100+' : item.count }));
  });
  private readonly conversationCountsUnavailable = computed(() => {
    const tasks = this.conversationTasks();
    return tasks?.unattended === null || tasks?.readyToBuy === null;
  });
  readonly attentionUnavailable = computed(() =>
    this.conversationCountsUnavailable() ||
    this.inventoryAttention() === 'error' ||
    this.integrationAttention() === 'error',
  );
  readonly offerPath = computed(() => {
    const kind = this.businessSetup()?.offerKind;
    return kind ? OFFER_PATHS[kind] : null;
  });
  readonly themeReady = signal(false);
  readonly paymentsReady = signal(false);
  readonly domainReady = signal(false);
  readonly shippingReady = signal(false);
  readonly channelReady = signal(false);
  readonly hasConversation = signal(false);
  readonly hasOrder = signal(false);
  readonly agentScore = signal(0);
  readonly agentMaxScore = signal(0);
  readonly prompt = signal('');
  readonly composerActive = signal(false);
  readonly homePlusOpen = signal(false);
  readonly generateApps = signal(false);

  constructor() {
    this.destroyRef.onDestroy(() => this.homeDictation.destroy());
    this.billing.planUsageUpdates.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(usage => this.usage.set(usage));
  }

  startHomeDictation(): void {
    if (this.homeDictating() || this.assistant.open()) return;
    this.homePlusOpen.set(false);
    this.composerActive.set(true);
    this.homeDictation.start({
      getText: () => this.prompt(),
      setText: (value) => this.prompt.set(value),
    });
  }

  cancelHomeDictation(): void {
    this.homeDictation.cancel();
  }

  confirmHomeDictation(): void {
    this.homeDictation.confirm();
  }

  readonly businessName = computed(
    () => this.account.profile()?.business.name?.trim() || 'Tu negocio',
  );

  readonly items = computed<ChecklistItem[]>(() => ([
    {
      id: 'product',
      title: 'Agrega tu primer producto',
      body: 'Comienza con un título, un precio y una foto. Siempre puedes agregar más detalles más adelante.',
      done: this.hasProduct(),
      cta: 'Agregar producto',
      link: '/products',
      icon: 'package',
    },
    {
      id: 'theme',
      title: 'Elige el diseño de tu tienda',
      body: 'Elige un tema que se ajuste a tu marca y personalízalo.',
      done: this.themeReady(),
      cta: 'Elegir tema',
      link: '/store',
      icon: 'palette',
    },
    {
      id: 'payments',
      title: 'Configura los pagos',
      body: 'Elige un proveedor de pagos para que los clientes paguen con tarjeta o billetera digital.',
      done: this.paymentsReady(),
      cta: 'Activar pagos',
      link: '/payments',
      icon: 'creditCard',
    },
    {
      id: 'domain',
      title: 'Obtén un dominio personalizado',
      body: 'Dale a tu tienda una URL con tu marca que sea fácil de encontrar, recordar y genere confianza.',
      done: this.domainReady(),
      cta: 'Configurar dominio',
      link: '/domain',
      icon: 'globe',
    },
    {
      id: 'shipping',
      title: 'Revisa las tarifas de envío',
      body: 'Revisa los valores predeterminados que se configuraron según tu sucursal.',
      done: this.shippingReady(),
      cta: 'Revisar tarifas',
      link: '/settings/shipping',
      icon: 'truck',
    },
    {
      id: 'seller',
      title: 'Configura Ago',
      body: 'Personaliza cómo responde Ago y pruébalo antes de que atienda a tus clientes.',
      done: this.agentReady(),
      cta: 'Configurar Ago',
      link: '/seller',
      icon: 'bot',
    },
    {
      id: 'channel',
      title: 'Conecta WhatsApp',
      body: 'Conecta el número de tu negocio para que Ago pueda responder a tus clientes.',
      done: this.channelReady(),
      cta: 'Conectar WhatsApp',
      link: '/channels',
      icon: 'smartphone',
    },
    {
      id: 'chat',
      title: 'Recibe tu primera conversación',
      body: 'Escribe al WhatsApp de tu negocio y revisa cómo responde Ago.',
      done: this.hasConversation(),
      cta: 'Ver mensajes',
      link: '/messages',
      icon: 'message',
    },
    {
      id: 'appointment',
      title: 'Publica tu primer horario',
      body: 'Elige un horario para que Ago pueda ofrecer citas por WhatsApp.',
      done: Boolean(this.businessSetup()?.hasOpenSlot || this.businessSetup()?.hasPendingBooking),
      cta: 'Publicar un horario',
      link: '/appointments',
      queryParams: { nuevo: '1' },
      icon: 'calendar',
    },
    {
      id: 'booking',
      title: 'Prueba una reserva por WhatsApp',
      body: 'Escríbele a Ago desde otro número, pide una cita y comprueba que aparezca confirmada en Reservas.',
      done: Boolean(this.businessSetup()?.hasPendingBooking),
      cta: 'Ver reservas',
      link: '/appointments',
      icon: 'calendar',
    },
    {
      id: 'order',
      title: 'Recibe tu primer pedido',
      body: 'Crea un pedido desde una conversación o desde Pedidos y revisa su estado de pago.',
      done: this.hasOrder(),
      cta: 'Ver pedidos',
      link: '/orders',
      icon: 'shoppingBag',
    },
  ] satisfies ChecklistItem[]).map<ChecklistItem>(item => {
    const kind = this.businessSetup()?.offerKind;
    if (item.id === 'order' && kind === 'DIGITAL') {
      return {
        ...item,
        title: 'Comprueba la entrega digital',
        body: 'Revisa un pedido digital pagado y comprueba el acceso que recibe el comprador.',
        done: this.ordersForSetup().some(order => PAID_ORDER_STATUSES.has(order.status) &&
          order.items.some(row => this.products().some(product => product.id === row.productId && product.kind === 'DIGITAL'))),
      };
    }
    if (item.id === 'order' && kind === 'PRODUCT') {
      return {
        ...item,
        body: 'Revisa un pedido de producto físico y comprueba su forma de entrega o recojo.',
        done: this.ordersForSetup().some(order =>
          order.status !== 'DRAFT' && order.status !== 'CANCELLED' && Boolean(order.delivery) &&
          order.items.some(row => this.products().some(product => product.id === row.productId && product.kind === 'PRODUCT'))),
      };
    }
    const path = this.offerPath();
    if (item.id !== 'product' || !path) return item;
    const hasDraft = this.products().some(product => product.kind === kind && product.status === 'DRAFT');
    return {
      ...item,
      title: hasDraft ? 'Revisa y publica tu primera oferta' : path.title,
      body: path.body,
      cta: hasDraft ? 'Ver borradores' : path.cta,
      icon: path.icon,
      done: this.hasSelectedOffer(),
      queryParams: hasDraft ? { kind: path.filter, status: 'draft' } : { nuevo: path.kindParam },
    };
  }).filter(item => {
    const usage = this.usage();
    const kind = this.businessSetup()?.offerKind;
    switch (item.id) {
      case 'theme': return !kind && usage?.integrations.includes('store') === true;
      case 'domain': return !kind && usage?.integrations.includes('store') === true && usage.integrations.includes('custom_domain');
      case 'shipping': return !kind || kind === 'PRODUCT';
      case 'payments':
      case 'order': return kind !== 'SERVICE';
      case 'appointment': return kind === 'SERVICE' && this.channelReady() && this.businessSetup()?.hasBookableService === true;
      case 'booking': return kind === 'SERVICE' && Boolean(this.businessSetup()?.hasOpenSlot || this.businessSetup()?.hasPendingBooking);
      case 'product': return item.done || this.canAddProduct();
      case 'channel':
      case 'chat': return item.done || this.canStartConversation();
      default: return true;
    }
  }));

  readonly hasSelectedOffer = computed(() => {
    const kind = this.businessSetup()?.offerKind;
    return kind ? this.products().some(product => product.kind === kind && product.isAvailable) : this.hasProduct();
  });

  readonly remainingSteps = computed(() =>
    this.items().filter(item => !item.done && item.id !== this.nextItem()?.id),
  );

  readonly assistantHints = computed<readonly [string, string]>(() => {
    const service = this.businessSetup()?.offerKind === 'SERVICE';
    return [
      service ? 'Ayúdame a describir mi servicio' : 'Ayúdame a describir un producto',
      '¿Cómo puedo mejorar mi catálogo?',
    ];
  });

  readonly homePlusItems = ASSISTANT_CHAT_MENU_ITEMS;

  readonly completedCount = computed(
    () => this.items().filter((item) => item.done).length,
  );

  readonly progressPercent = computed(() => {
    const total = this.items().length;
    if (!total) return 0;
    return Math.round((this.completedCount() / total) * 100);
  });

  readonly nextStepId = computed(() => this.items().find((item) => !item.done)?.id);
  readonly nextItem = computed(() => this.items().find((item) => !item.done));
  readonly readyToSell = computed(() => {
    if (!this.canStartConversation() || !this.agentReady() || !this.hasSelectedOffer() || !this.channelReady()) return false;
    const setup = this.businessSetup();
    switch (setup?.offerKind) {
      case 'PRODUCT': return this.paymentsReady() && this.shippingReady();
      case 'DIGITAL': return this.paymentsReady();
      case 'SERVICE': return !setup.hasBookableService || setup.hasOpenSlot || setup.hasPendingBooking;
      default: return true;
    }
  });

  askAgoAboutOffer(): void {
    const path = this.offerPath();
    if (!path) return;
    const next = this.nextItem();
    this.openAssistantWith(
      next?.id === 'product' ? path.prompt :
        next ? `Guíame con el siguiente paso para mi negocio: ${next.title}. ${next.body}` :
          'Ayúdame a probar el flujo de mi negocio con Ago.',
    );
  }

  ngOnInit(): void {
    void this.loadAgoResults();
    void this.loadIntegrationAttention();
    void this.loadInventoryAttention();
    void this.loadConversationTasks();
    void this.load();
  }

  async loadAgoResults(): Promise<void> {
    this.agoResults.set({ status: 'loading' });
    try {
      const summary = await this.metrics.summary(7);
      if (!this.destroyRef.destroyed) this.agoResults.set(summary.ago ? { status: 'ready', summary } : { status: 'error' });
    } catch {
      if (!this.destroyRef.destroyed) this.agoResults.set({ status: 'error' });
    }
  }

  async loadIntegrationAttention(): Promise<void> {
    this.integrationAttention.set('loading');
    try {
      const connections = await this.commerceIntegrations.list();
      const count = connections.filter(connection =>
        connection.status === 'ERROR' || connection.status === 'REAUTH_REQUIRED' ||
        (connection.status === 'CONNECTED' &&
          (connection.latestSync?.status === 'FAILED' || connection.latestSync?.status === 'PARTIAL')),
      ).length;
      if (!this.destroyRef.destroyed) this.integrationAttention.set(count);
    } catch {
      if (!this.destroyRef.destroyed) this.integrationAttention.set('error');
    }
  }

  async loadInventoryAttention(): Promise<void> {
    this.inventoryAttention.set('loading');
    try {
      const rows = await this.catalog.inventory();
      if (!this.destroyRef.destroyed) this.inventoryAttention.set(rows.filter(isLowStock).length);
    } catch {
      if (!this.destroyRef.destroyed) this.inventoryAttention.set('error');
    }
  }

  async loadConversationTasks(): Promise<void> {
    this.conversationTasks.set(null);
    const [unattended, readyToBuy] = await Promise.allSettled([
      this.messaging.listConversations({ unattended: true }),
      this.messaging.listConversations({ readyToBuy: true }),
    ]);
    if (this.destroyRef.destroyed) return;
    this.conversationTasks.set({
      unattended: unattended.status === 'fulfilled' ? unattended.value.length : null,
      readyToBuy: readyToBuy.status === 'fulfilled' ? readyToBuy.value.length : null,
    });
  }

  retryAttention(): void {
    if (this.conversationCountsUnavailable()) void this.loadConversationTasks();
    if (this.inventoryAttention() === 'error') void this.loadInventoryAttention();
    if (this.integrationAttention() === 'error') void this.loadIntegrationAttention();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const usage = await this.billing.getUsage();
      const [agent, products, channels, conversations, orders, store, payments, shipping, domain, setup] =
        await Promise.all([
          this.agents.getPrimary().catch((error: unknown) => {
            if (error instanceof HttpErrorResponse && error.status === 404) return null;
            throw error;
          }),
          this.catalog.list(),
          this.messaging.listChannels(),
          this.messaging.listConversations(),
          this.orders.list({ tab: 'all' }),
          usage.integrations.includes('store') ? this.storeApi.get().catch(() => null) : null,
          this.paymentsApi.get().catch(() => null),
          this.shippingApi.get().catch(() => null),
          usage.integrations.includes('store') && usage.integrations.includes('custom_domain')
            ? this.integrationsApi.getCustomDomain().catch(() => null) : null,
          firstValueFrom(this.tenants.getSetup()),
          this.account.profile() ? Promise.resolve(null) : this.account.load().catch(() => null),
        ]);

      this.usage.set(usage);
      this.businessSetup.set(setup);
      this.products.set(products);
      this.ordersForSetup.set(orders);

      this.agentScore.set(agent?.quality.score ?? 0);
      this.agentMaxScore.set(agent?.quality.max ?? 0);
      this.agentReady.set(
        Boolean(agent?.isActive && agent.quality.score >= 80 && agent.handoffMessage?.trim()),
      );
      this.hasProduct.set(products.some((product) => product.isAvailable));
      this.themeReady.set(
        Boolean(
          store &&
            (store.storefront.status === 'PUBLISHED' ||
              store.storefront.logoUrl ||
              store.checklist.some((item) => item.id === 'logo' && item.done)),
        ),
      );
      this.paymentsReady.set(Boolean(payments?.connected));
      this.domainReady.set(domain?.status === 'active');
      this.shippingReady.set(
        Boolean(
          shipping &&
            (shipping.shippingOriginUbigeo ||
              (shipping.pickupEnabled && shipping.pickupAddress?.trim()) ||
              (shipping.deliveryEnabled && shipping.carrierRates)),
        ),
      );
      this.channelReady.set(
        channels.some(
          (channel) =>
            channel.type === 'WHATSAPP' &&
            channel.healthStatus === 'CONNECTED',
        ),
      );
      this.hasConversation.set(conversations.length > 0);
      this.hasOrder.set(orders.length > 0);
    } catch {
      this.errorMessage.set(
        'No pudimos cargar tu avance. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  /** Home composer “Recientes” → full assistant panel on the Conversaciones list. */
  openRecentConversations(): void {
    this.homePlusOpen.set(false);
    this.assistant.openRecentConversations();
  }

  onComposerActivate(): void {
    this.composerActive.set(true);
  }

  onComposerFocusIn(): void {
    this.composerActive.set(true);
  }

  onComposerFocusOut(event: FocusEvent): void {
    const root = event.currentTarget as HTMLElement | null;
    // Let focus move between composer controls before closing its menu.
    window.setTimeout(() => {
      if (!root?.contains(document.activeElement)) {
        this.composerActive.set(false);
        this.homePlusOpen.set(false);
      }
    }, 0);
  }

  toggleHomePlus(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.composerActive.set(true);
    this.homePlusOpen.update((open) => !open);
  }

  toggleGenerateApps(): void {
    this.generateApps.update((value) => !value);
  }

  onHomePlus(id: string): void {
    this.homePlusOpen.set(false);
    this.assistant.onPlus(id);
  }

  onHomeComposerSubmitted(text: string): void {
    this.prompt.set('');
    this.homePlusOpen.set(false);
    this.openAssistantWith(text);
  }

  private openAssistantWith(text: string): void {
    const next = text.trim();
    if (!next) return;
    this.assistant.openWith(next, 'dock');
  }

}
