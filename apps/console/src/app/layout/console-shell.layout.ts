import { ConsoleAccountMenuComponent } from './console-account-menu.component';
import { ConsoleSidebarComponent } from './console-sidebar.component';
import { ConsoleBrandRowComponent } from './console-brand-row.component';
import { ConsoleWorkspaceComponent } from './console-workspace.component';
import { ConsoleNavigationLinksComponent, type ConsoleNavigationItem } from './console-navigation-links.component';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, distinctUntilChanged, filter, fromEvent, map, merge, of, startWith, switchMap, timer } from 'rxjs';
import { LiveApiService } from '../core/api/live-api.service';
import { OrdersApiService } from '../core/api/orders-api.service';
import { AuthApiService } from '../core/auth/auth-api.service';
import { AccountApiService } from '../core/api/account-api.service';
import { BillingApiService, IntegrationKey, PlanUsage } from '../core/api/billing-api.service';
import {
  INTEGRATIONS,
  IntegrationsStateService,
} from '../core/integrations/integrations-state.service';
import {
  DsIconComponent,
  DsIconName,
  DsBannerComponent,
  DsBannerTone,
  DsLinkComponent,
  DsMenuComponent,
  DsModalDirective,
  DsToastComponent,
} from '@agopify/ui';
import { SELLER_SECTIONS } from '../features/seller/seller-config';
import { initialsOf } from '../features/profile/profile-utils';
import { CONSOLE_CONTEXTS, STORE_NAV_ITEMS, contextForUrl, isContextLinkActive, normalizeSearch, type ContextLink } from './console-context';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';
import { ConsoleAssistantLayoutService } from './console-assistant-layout.service';
import { CatalogApiService, type ProductDto } from '../core/api/catalog-api.service';
import { TenantsApiService } from '../core/api/tenants-api.service';
import { AssistantComposer } from '../features/get-started/assistant-composer';
import { HomeAssistantPanel } from '../features/get-started/home-assistant.panel';

type ConsoleNavItem = ConsoleNavigationItem & {
  /** Shown only while this integration is active. */
  integration?: IntegrationKey;
  managerOnly?: boolean;
};

type ConsoleNavGroup = {
  id: string;
  label: string | null;
  items: ConsoleNavItem[];
};

type SearchFilter = 'all' | 'products' | 'orders' | 'seller' | 'connections' | 'settings';

type PaletteAction = {
  id: string;
  label: string;
  hint: string;
  path: string;
  icon: DsIconName;
  integration?: IntegrationKey;
};

type QuotaWarning = {
  tone: DsBannerTone;
  title: string | null;
  message: string;
};

@Component({
  selector: 'app-console-shell',
  standalone: true,
  imports: [
    ConsoleAccountMenuComponent,
    DsLinkComponent,
    RouterOutlet,
    ConsoleWorkspaceComponent,
    ConsoleSidebarComponent,
    ConsoleBrandRowComponent,
    ConsoleNavigationLinksComponent,
    RouterLink,
    RouterLinkActive,
    DsIconComponent,
    DsBannerComponent,
    DsModalDirective,
    DsToastComponent,
    NgTemplateOutlet,
    DsMenuComponent,
    ConsoleRailTooltipDirective,
    AssistantComposer,
    HomeAssistantPanel,
  ],
  templateUrl: './console-shell.layout.html',
 /* Fixed to the viewport like / — document scroll cannot move the white sheet. */
  host: { class: 'tw:fixed tw:inset-0 tw:block tw:overflow-hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleShellLayout {
  private readonly auth = inject(AuthApiService);
  private readonly account = inject(AccountApiService);
  private readonly billing = inject(BillingApiService);
  private readonly integrations = inject(IntegrationsStateService);
  private readonly router = inject(Router);
  private readonly orders = inject(OrdersApiService);
  private readonly document = inject(DOCUMENT);
  private readonly live = inject(LiveApiService);
  private readonly liveEnabled = computed(() => this.integrations.isActive('tiktok_live'));
  private readonly hasActiveLiveSession = toSignal(toObservable(this.liveEnabled).pipe(
    switchMap(enabled => enabled ? merge(
      this.live.sessionChanges$,
      merge(timer(60_000, 60_000), fromEvent(this.document, 'visibilitychange'))
        .pipe(filter(() => this.document.visibilityState === 'visible')),
    ).pipe(
      startWith(null),
      switchMap(() => this.live.activeSession().pipe(map(session => !!session.id), catchError(() => of(false)))),
    ) : of(false)),
  ), { initialValue: false });
  readonly newOrderCount = toSignal(merge(
    this.orders.orderChanges,
    this.router.events.pipe(filter(event => event instanceof NavigationEnd)),
    merge(timer(60_000, 60_000), fromEvent(this.document, 'visibilitychange'))
      .pipe(filter(() => this.document.visibilityState === 'visible')),
  ).pipe(
    startWith(null),
    switchMap(() => this.orders.countNew().pipe(map(result => result.count), catchError(() => EMPTY))),
  ), { initialValue: 0 });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly catalog = inject(CatalogApiService);
  private readonly tenants = inject(TenantsApiService);
  private readonly destroyRef = inject(DestroyRef);
  readonly assistant = inject(ConsoleAssistantLayoutService);
  /** @deprecated Prefer `assistant` — kept for existing template/tests during rename. */
  readonly assistantLayout = this.assistant;
  private readonly assistantPanel = viewChild(HomeAssistantPanel);

  readonly paletteOpen = signal(false);
  readonly mobileNavOpen = signal(false);
  /** User preference for condensed rail (Ctrl+B / toggle). */
  readonly navCollapsed = signal(false);
  readonly paletteQuery = signal('');
  readonly paletteFilter = signal<SearchFilter>('all');
  readonly paletteFiltersOpen = signal(false);
  readonly paletteIndex = signal(0);
  readonly paletteLoading = signal(false);
  readonly paletteError = signal(false);
  readonly paletteProducts = signal<ProductDto[]>([]);
  private paletteProductsLoaded = false;
  readonly paletteRecent = signal<PaletteAction[]>([]);
  readonly searchFilters = [
    { id: 'all', label: 'Todo' }, { id: 'products', label: 'Productos' },
    { id: 'orders', label: 'Pedidos' },
    { id: 'seller', label: 'Ago' }, { id: 'connections', label: 'Conexiones' },
    { id: 'settings', label: 'Ajustes' },
  ] as const;
  readonly activeSearchFilter = computed(() =>
    this.searchFilters.find(filter => filter.id === this.paletteFilter() && filter.id !== 'all'),
  );
  /** Usage limits and expiry guidance for members without billing permissions. */
  readonly quotaWarning = signal<QuotaWarning | null>(null);
  readonly canReactivate = signal(false);
  private receivedPlanOverview = false;
  /** Compact trial countdown pinned in the navigation rail. */
  readonly trialDaysLeft = signal<number | null>(null);
  readonly trialLabel = computed(() => {
    const days = this.trialDaysLeft();
    if (days === null) return null;
    if (days <= 1) return 'La prueba termina hoy';
    return `La prueba termina en ${days} días`;
  });
  readonly subscriptionNotice = computed(() => {
    const label = this.trialLabel();
    return label ? { label, action: 'Suscribirse' } : null;
  });

  readonly userName = computed(() => {
    const profile = this.account.profile();
    return profile?.fullName || profile?.email || '';
  });
  readonly businessName = computed(() => this.account.profile()?.business.name ?? 'Tu negocio');
  readonly userEmail = computed(() => this.account.profile()?.email ?? '');
  readonly userInitials = computed(() => {
    const profile = this.account.profile();
    return profile ? initialsOf(profile.fullName, profile.email) : '';
  });

  private readonly baseNavGroups: ConsoleNavGroup[] = [
    {
      id: 'main',
      label: null,
      items: [
        { label: 'Inicio', path: '/', icon: 'home' },
        { label: 'Pedidos', path: '/orders', icon: 'shoppingBag' },
        { label: 'Borradores', path: '/orders/drafts', icon: 'fileText', parentPath: '/orders' },
        { label: 'Pedidos abandonados', path: '/orders/abandoned', icon: 'clock', parentPath: '/orders' },
        { label: 'Envíos', path: '/shipping', icon: 'truck', parentPath: '/orders' },
        { label: 'Productos', path: '/products', icon: 'package' },
        { label: 'Colecciones', path: '/products/collections', icon: 'layers', parentPath: '/products' },
        { label: 'Inventario', path: '/inventory', icon: 'layers', parentPath: '/products' },
        { label: 'Mensajes', path: '/messages', icon: 'message' },
        { label: 'Clientes', path: '/customers', icon: 'users' },
        { label: 'Marketing', path: '/marketing', icon: 'megaphone', managerOnly: true },
        { label: 'Reservas', path: '/appointments', icon: 'calendar', managerOnly: true },
        { label: 'Descuentos', path: '/discounts', icon: 'ticketPercent', integration: 'store' },
        { label: 'Métricas', path: '/metrics', icon: 'chartLine' },
      ],
    },
    {
      id: 'business',
      label: 'Configurar a Ago',
      items: [
        { label: 'Ago', path: '/seller', icon: 'bot' },
        { label: 'Conocimiento', path: '/knowledge', icon: 'bookOpen', parentPath: '/seller' },
      ],
    },
    {
      id: 'connect',
      label: 'Conexiones',
      items: [
        { label: 'Canales', path: '/channels', icon: 'radio' },
        { label: 'Cobros', path: '/payments', icon: 'wallet' },
        { label: 'Integraciones', path: '/integrations', icon: 'plug' },
      ],
    },
  ];

  private readonly baseFooterItems: ConsoleNavItem[] = [
    { label: 'Configuración', path: '/settings', icon: 'settings' },
  ];
  readonly accountItems: ConsoleNavItem[] = [
    { label: 'Mi cuenta', path: '/profile', icon: 'user' },
    { label: 'Seguridad', path: '/profile/security', icon: 'shieldCheck' },
  ];
  readonly accountHelpItem: ConsoleNavItem = { label: 'Centro de ayuda', path: '/help', icon: 'circleHelp' };

  /** Pages of active integrations, placed right after their closest sibling. */
  private readonly activeIntegrations = computed(() =>
    INTEGRATIONS.filter((integration) => this.integrations.isActive(integration.key)),
  );

  private readonly businessSetup = toSignal(merge(
    this.tenants.setupChanges,
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects.split(/[?#]/)[0]),
      distinctUntilChanged(),
    ),
  ).pipe(
    startWith(null),
    switchMap(() => this.tenants.getSetup().pipe(catchError(() => EMPTY))),
  ));

  private isOperationalLinkVisible(path: string): boolean {
    const setup = this.businessSetup();
    switch (path) {
      case '/appointments':
        return this.auth.isManager() && Boolean(setup?.hasBookableService || setup?.hasPendingBooking);
      case '/inventory':
      case '/shipping':
        return setup?.hasPhysicalProducts === true;
      default:
        return true;
    }
  }

  private readonly planTier = signal<PlanUsage['planTier'] | null>(null);

  readonly navGroups = computed<ConsoleNavGroup[]>(() =>
    this.baseNavGroups.map((group) => ({
      ...group,
      items: [
        ...group.items.filter(
          (item) => (!item.managerOnly || this.auth.isManager()) &&
            (item.path !== '/marketing' || (this.planTier() !== null && this.planTier() !== 'GROW')) &&
            this.isOperationalLinkVisible(item.path) &&
            (!item.integration || this.integrations.isActive(item.integration)),
        ),
        ...(group.id === 'connect' && this.liveEnabled() && this.hasActiveLiveSession()
          ? [{ label: 'TikTok LIVE · En vivo', path: '/channels/tiktok-live/active', icon: 'radio' as const }]
          : []),
        ...this.activeIntegrations()
          .filter((integration) => {
            const section = integration.group === 'catalog' || integration.group === 'results'
              ? 'main'
              : integration.group;
            return section === group.id && integration.sidebar !== false;
          })
          .flatMap((integration) => {
            const item: ConsoleNavItem = {
              label: integration.navLabel,
              path: integration.path.split('?')[0],
              icon: integration.icon,
            };
            return integration.key === 'store'
              ? [item, ...STORE_NAV_ITEMS.filter(link => link.section === 'preferencias').map(link => ({ ...link, parentPath: item.path }))]
              : [item];
          }),
      ],
    })),
  );

  readonly footerItems = computed<ConsoleNavItem[]>(() => {
    const team = this.activeIntegrations().filter((integration) => integration.group === 'footer');
    return [
      ...team
        .filter((integration) => integration.sidebar !== false)
        .map((integration) => ({
          label: integration.navLabel,
          path: integration.path.split('?')[0],
          icon: integration.icon,
        })),
      ...this.baseFooterItems,
    ];
  });

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly isHome = computed(() => this.currentUrl().split(/[?#]/)[0] === '/');
  readonly isMessages = computed(() => this.currentUrl().split(/[;?#]/)[0] === '/messages');
  readonly assistantContext = computed(() => this.isMessages() ? this.assistant.context() : null);
  readonly assistantContextSheet = computed(() => !!this.assistantContext() && this.assistant.contextSheet());
  readonly assistantDockOpen = computed(() => this.isMessages()
    ? !!this.assistantContext() && !this.assistantContextSheet()
    : this.assistant.dockOpen());
  readonly assistantDockMin = 320;
  readonly assistantDockMax = 560;
  readonly assistantDockWidth = signal(356);
  readonly assistantDockWidthStyle = computed(() => 'min(' + this.assistantDockWidth() + 'px, 42vw)');
  private assistantResizeStart = { x: 0, width: 0 };

  startAssistantResize(event: PointerEvent): void {
    if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
    this.assistantResizeStart = {
      x: event.clientX,
      width: Math.min(this.assistantDockWidth(), Math.round(window.innerWidth * 0.42)),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  moveAssistantResize(event: PointerEvent): void {
    if (!(event.currentTarget instanceof HTMLElement) || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    this.setAssistantDockWidth(this.assistantResizeStart.width + this.assistantResizeStart.x - event.clientX);
  }

  resizeAssistantWithKeyboard(event: KeyboardEvent): void {
    const width = Math.min(this.assistantDockWidth(), Math.round(window.innerWidth * 0.42));
    const next = {
      ArrowLeft: width + 16,
      ArrowRight: width - 16,
      Home: this.assistantDockMin,
      End: this.assistantDockMax,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    this.setAssistantDockWidth(next);
  }

  private setAssistantDockWidth(width: number): void {
    const max = Math.min(this.assistantDockMax, Math.round(window.innerWidth * 0.42));
    this.assistantDockWidth.set(Math.min(max, Math.max(this.assistantDockMin, Math.round(width))));
  }
  readonly isPlans = computed(() => this.currentUrl().split(/[?#]/)[0] === '/plans');
  readonly context = computed(() => contextForUrl(this.currentUrl()));
  /**
 * settings: primary nav is forced condensed while the context subnav is open
 * (no Expandir control; preference restored on leave).
 */
  readonly railCollapsed = computed(() => !!this.context() || this.navCollapsed());
  readonly hasAssistantFloat = computed(
    () => !this.isHome() && !this.isMessages() && !(this.isPlans() && this.canReactivate()),
  );
  readonly showAssistantFloat = computed(() => this.hasAssistantFloat() && !this.assistant.open());
  private readonly assistantClosedOn = signal<string | null>(null);
  readonly returningAssistantFloat = computed(() => this.assistantClosedOn() === this.currentUrl());
  /**
   * Full-panel left inset: condensed rail, plus the context sidebar when settings is open.
   * Matches Shopify Sidekick fullscreen (sidebar stays visible).
   */
  readonly assistantInsetStart = computed(() => {
    if (this.railCollapsed()) {
      const rail = 'var(--ds-console-rail-width, 3.75rem)';
      if (this.context()) {
        return `calc(${rail} + var(--ds-console-context-sidebar-width, 15rem))`;
      }
      return rail;
    }
    return 'var(--ds-console-sidebar-width, 13.75rem)';
  });
  readonly contextLocation = computed(() => this.context()?.groups.flatMap(group => group.items).find(item => this.isContextActive(item))?.label);
  readonly settingsReturnUrl = signal(this.router.parseUrl('/'));

  isContextActive(item: ContextLink): boolean { return isContextLinkActive(item, this.currentUrl()); }

  readonly currentLocation = computed(() => {
    if (this.context()) return { group: this.context()!.label, label: this.contextLocation() ?? this.context()!.label };
    const storeLocation = STORE_NAV_ITEMS.find(item => this.isContextActive(item));
    if (storeLocation) return { group: 'Tienda web', label: storeLocation.label };
    const path = this.currentUrl().split(/[?#]/)[0];
    if (path.startsWith('/channels/tiktok-live')) return { group: 'Canales', label: 'TikTok LIVE' };
    const sellerSection = SELLER_SECTIONS.find(section => path === `/seller/${section.id}`);
    if (sellerSection) return { group: 'Ago', label: sellerSection.label };
    if (path === '/products/collections') return { group: 'Productos', label: 'Colecciones' };
    if (path === '/products/import') return { group: 'Productos', label: 'Importar catálogo' };
    if (path === '/orders/drafts' || path === '/orders/drafts/new') return { group: 'Pedidos', label: 'Borradores' };
    if (path === '/orders/abandoned') return { group: 'Pedidos', label: 'Pedidos abandonados' };
    if (path.startsWith('/customers/')) return { group: 'Clientes', label: 'Ficha del cliente' };
    for (const group of [...this.navGroups(), ...this.baseNavGroups]) {
      for (const item of group.items) {
        if (path === item.path || path.startsWith(`${item.path}/`)) {
          return { group: group.label, label: item.label };
        }
      }
    }
    const item = [...this.footerItems(), ...this.accountItems, this.accountHelpItem].find((entry) => entry.path === path);
    const integration = INTEGRATIONS.find((entry) => entry.path === path);
    return {
      group: 'Tu negocio',
      label:
        item?.label ?? integration?.name ?? (path === '/profile' ? 'Mi perfil' : 'Consola'),
    };
  });

  readonly contentHref = computed(() => `${this.currentUrl().split('#')[0]}#console-main`);

  readonly navigationActive = (item: ConsoleNavItem) => this.isInSection(item);

  isInSection(item: ConsoleNavItem): boolean {
    if (item.section) return this.isContextActive(item);
    if (item.path === '/store') return this.isContextActive({ ...item, section: 'temas' });
    const path = this.currentUrl().split(/[?#]/)[0];
    if (item.path === '/channels' && path === '/channels/tiktok-live/active' &&
      this.liveEnabled() && this.hasActiveLiveSession()) return false;
    return path === item.path || path.startsWith(`${item.path}/`);
  }

  toggleNavigation(): void {
    /* The settings sidebar locks the primary rail in its compact state. */
    if (this.context()) return;
    this.navCollapsed.update((collapsed) => !collapsed);
    afterNextRender(() => {
      this.element.nativeElement.querySelector<HTMLButtonElement>('#console-navigation [data-nav-toggle]')?.focus();
    }, { injector: this.injector });
  }

  readonly paletteActions: PaletteAction[] = [
    {
      id: 'start',
      label: 'Inicio',
      hint: 'Primeros pasos',
      path: '/',
      icon: 'rocket',
    },
    {
      id: 'payments',
      label: 'Conectar Mercado Pago',
      hint: 'Cobros · tarjeta y Yape',
      path: '/payments',
      icon: 'wallet',
    },
    {
      id: 'whatsapp',
      label: 'Conectar WhatsApp',
      hint: 'Conecta el número de tu negocio',
      path: '/channels',
      icon: 'whatsapp',
    },
    {
      id: 'test-seller',
      label: 'Probar Ago',
      hint: 'Prueba el vendedor sin clientes reales',
      path: '/seller/profile',
      icon: 'bot',
    },
    ...SELLER_SECTIONS.map((section) => ({
      id: `seller-${section.id}`,
      label: section.label,
      hint: `Ago · ${section.hint}`,
      path: `/seller/${section.id}`,
      icon: section.icon,
    })),
    {
      id: 'knowledge',
      label: 'Conocimiento del negocio',
      hint: 'Preguntas frecuentes y políticas compartidas por tus agentes',
      path: '/knowledge',
      icon: 'bookOpen',
    },
    {
      id: 'products',
      label: 'Productos',
      hint: 'Catálogo vendible',
      path: '/products',
      icon: 'package',
    },
    {
      id: 'inventory',
      label: 'Inventario',
      hint: 'Stock por SKU',
      path: '/inventory',
      icon: 'layers',
    },
    {
      id: 'coupons',
      label: 'Descuentos',
      hint: 'Promociones para tu tienda web',
      path: '/discounts',
      icon: 'ticketPercent',
      integration: 'store',
    },
    {
      id: 'messages',
      label: 'Mensajes',
      hint: 'Conversaciones y atención a clientes',
      path: '/messages',
      icon: 'message',
    },
    {
      id: 'orders',
      label: 'Pedidos',
      hint: 'Pedidos y pagos de compradores',
      path: '/orders',
      icon: 'shoppingBag',
    },
    {
      id: 'shipping',
      label: 'Envíos',
      hint: 'Delivery, agencias y recojo',
      path: '/shipping',
      icon: 'truck',
    },
    {
      id: 'plans',
      label: 'Planes',
      hint: 'Tu plan y límites',
      path: '/plans',
      icon: 'creditCard',
    },
    {
      id: 'billing',
      label: 'Facturación',
      hint: 'Historial de pagos de tu plan y chats extra',
      path: '/billing',
      icon: 'creditCard',
    },
    {
      id: 'profile',
      label: 'Mi perfil',
      hint: 'Nombre, contraseña y sesiones',
      path: '/profile',
      icon: 'user',
    },
    {
      id: 'help',
      label: 'Ayuda',
      hint: 'Ayuda de la consola',
      path: '/help',
      icon: 'circleHelp',
    },
  ];

  readonly filteredPalette = computed(() => {
    const q = this.paletteQuery().trim().toLowerCase();
    const actions: PaletteAction[] = [
      ...this.paletteActions.filter(
        (action) => !action.integration || this.integrations.isActive(action.integration),
      ),
      ...this.activeIntegrations().filter(integration => integration.sidebar !== false ||
        !STORE_NAV_ITEMS.some(item => item.path === integration.path),
      ).map((integration) => ({
        id: `integration-${integration.key}`,
        label: integration.name,
        hint: 'Integración activa',
        path: integration.path,
        icon: integration.icon,
      })),
      {
        id: 'integrations',
        label: 'Integraciones',
        hint: 'Canales, cobros, equipo y tienda web',
        path: '/integrations',
        icon: 'plug',
      },
    ];
    actions.push(...CONSOLE_CONTEXTS.flatMap(context => context.groups.flatMap(group => group.items
      .filter(item => !actions.some(action => action.path === item.path))
      .map(item => ({ id: `context-${item.label}`, label: item.label, hint: context.label, path: item.path, icon: item.icon })))));
    actions.push(...STORE_NAV_ITEMS.map(item => ({
      id: `context-${item.label}`,
      label: item.label,
      hint: item.path === '/tracking' ? 'Tienda web · Píxel y Analytics' : 'Tienda web',
      path: item.path + (item.section && item.section !== 'temas' ? `?seccion=${item.section}` : ''),
      icon: item.icon,
    })));
    return actions.filter(action =>
      this.isOperationalLinkVisible(action.path) &&
      normalizeSearch(q).split(/\s+/).every(token => normalizeSearch(action.label + ' ' + action.hint).includes(token)),
    );
  });
  readonly searchResults = computed(() => {
    const filter = this.paletteFilter();
    const q = normalizeSearch(this.paletteQuery());
    const sections = this.filteredPalette().filter(action => {
      switch (filter) {
        case 'all': return true;
        case 'products': return ['/products', '/products/import', '/inventory', '/discounts'].includes(action.path);
        case 'orders': return ['/orders', '/shipping'].includes(action.path);
        case 'seller': return action.path.startsWith('/seller') || action.path === '/knowledge';
        case 'connections': return action.id.startsWith('integration-') || ['/channels', '/payments', '/integrations'].includes(action.path);
        case 'settings': return action.id.startsWith('context-') || ['/profile', '/help', '/plans', '/billing'].includes(action.path);
      }
    });
    const unique = [...new Map(sections.map(action => [action.path, action])).values()];
    if (!q && filter === 'all') return this.paletteRecent().filter(action => this.isOperationalLinkVisible(action.path)).slice(0, 7);
    const products: PaletteAction[] = (filter === 'all' || filter === 'products') && (q || filter === 'products') ? this.paletteProducts().filter(product => q.split(/\s+/).every(token => normalizeSearch(product.name + ' ' + (product.sku ?? '') + ' ' + (product.brand ?? '') + ' ' + (product.variants ?? []).map(variant => variant.sku ?? '').join(' ')).includes(token))).slice(0, 12).map(product => ({ id: `product-${product.id}`, label: product.name, hint: `Producto${product.sku ? ' · ' + product.sku : ''} · Ver en el catálogo`, path: '/products?q=' + encodeURIComponent(product.name), icon: 'package' })) : [];
    return [...products, ...unique.slice(0, 15)];
  });
  readonly searchShowsCatalog = computed(() =>
    this.paletteFilter() === 'products' ||
    (this.paletteFilter() === 'all' && !!this.paletteQuery().trim()),
  );
  readonly activeSearchIndex = computed(() => Math.min(this.paletteIndex(), this.searchResults().length - 1));
  readonly selectedSearchResult = computed(() => this.searchResults()[this.activeSearchIndex()]);

  constructor() {
    effect(() => {
      const panel = this.assistantPanel();
      const context = this.assistantContext();
      this.assistant.registerHistoryOpener(panel && !context ? () => panel.openHistory() : null);
      if (panel && context && !this.assistantContextSheet()) panel.focusContext();
    });
    this.destroyRef.onDestroy(() => {
      this.assistant.registerHistoryOpener(null);
      this.assistant.closeContext(false);
      this.assistant.close();
      this.assistant.resetChat();
      this.assistant.prompt.set('');
    });

    let previousContext: string | undefined;
    let previousCollapsed = false;
    effect(() => {
      const next = this.context()?.id;
      if (next === previousContext) return;
      if (!previousContext && next) {
        /* Remember preference before settings forces condensed. */
        previousCollapsed = untracked(this.navCollapsed);
      } else if (previousContext && !next) {
        this.navCollapsed.set(previousCollapsed);
      }
      previousContext = next;
    });
    const entryUrl = this.router.currentNavigation()?.finalUrl?.toString() ?? this.currentUrl();
    let previousUrl = entryUrl;
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ urlAfterRedirects }) => {
      if (!contextForUrl(previousUrl) && contextForUrl(urlAfterRedirects)) {
        this.settingsReturnUrl.set(this.router.parseUrl(previousUrl || '/'));
      }
      previousUrl = urlAfterRedirects;
    });
    this.billing.planUsageUpdates.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((usage) => {
      this.receivedPlanOverview = true;
      this.applyPlanUsage(usage);
    });
    void this.loadQuotaWarning(entryUrl);
    void this.integrations.refresh().catch(() => undefined);
    void this.account.load().catch(() => undefined);
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      (event.target instanceof Element && event.target.closest('dialog') && !this.paletteOpen())
    )
      return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.paletteOpen()) this.closePalette();
      else if (!this.mobileNavOpen()) this.openPalette();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (event.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      event.preventDefault();
      if (!this.mobileNavOpen()) this.toggleNavigation();
    }
  }

  private async loadQuotaWarning(entryUrl: string): Promise<void> {
    try {
      const usage = await this.billing.getUsage();
      if (this.destroyRef.destroyed || this.receivedPlanOverview) return;
      this.applyPlanUsage(usage);
      if (
        this.canReactivate() &&
        entryUrl === this.currentUrl() &&
        !this.router.currentNavigation() &&
        !['/plans', '/billing', '/help', '/profile'].includes(entryUrl.split(/[?#]/)[0])
      ) {
        void this.router.navigateByUrl('/plans');
      }
    } catch {
      // The plans screen can still consult billing when the entry request fails.
    }
  }

  private applyPlanUsage(usage: PlanUsage): void {
    this.planTier.set(usage.planTier);
    const daysLeft = usage.planExpiresAt
      ? Math.ceil((new Date(usage.planExpiresAt).getTime() - Date.now()) / 86_400_000)
      : null;
    this.trialDaysLeft.set(
      usage.planStatus === 'TRIAL' && daysLeft !== null ? Math.max(0, daysLeft) : null,
    );
    const canReactivate = usage.planStatus === 'EXPIRED' && this.auth.isManager();
    this.canReactivate.set(canReactivate);
    if (usage.planStatus === 'EXPIRED') {
      this.quotaWarning.set(canReactivate ? null : {
        tone: 'critical',
        title: 'Tu plan venció',
        message: 'Ago no atiende chats nuevos. Pide al propietario o a un administrador que reactive el plan.',
      });
    } else if (usage.conversationAtLimit) {
      this.quotaWarning.set({
        tone: 'warning',
        title: null,
        message: `Usaste tus ${usage.conversationQuota} chats nuevos de este mes. Ago sigue atendiendo a quienes ya te escribieron.`,
      });
    } else if (usage.aiAtLimit) {
      this.quotaWarning.set({
        tone: 'warning',
        title: null,
        message: 'Usaste las respuestas con IA de este mes. Ago sigue atendiendo con respuestas básicas. Suma chats extra o cambia de plan en Planes.',
      });
    } else if (usage.productAtLimit) {
      this.quotaWarning.set({
        tone: 'warning',
        title: null,
        message: `Llegaste al máximo de ${usage.productQuota} productos de tu plan.`,
      });
    } else if (
      usage.conversationQuota &&
      usage.conversationsUsed / usage.conversationQuota >= 0.85
    ) {
      this.quotaWarning.set({
        tone: 'warning',
        title: null,
        message: `Usaste ${usage.conversationsUsed} de tus ${usage.conversationQuota} chats nuevos de este mes.`,
      });
    } else {
      this.quotaWarning.set(null);
    }
  }

  private mobileAgoTrigger?: HTMLButtonElement;

  openMobileAgo(trigger: HTMLButtonElement): void {
    this.mobileAgoTrigger = trigger;
    this.assistant.openPanel('full');
  }

  closeAgo(): void {
    const trigger = this.mobileAgoTrigger;
    this.mobileAgoTrigger = undefined;
    if (!trigger && this.hasAssistantFloat()) this.assistantClosedOn.set(this.currentUrl());
    this.assistantPanel()?.stopVoice();
    this.assistant.close();
    if (trigger) afterNextRender(() => trigger.focus({ preventScroll: true }), { injector: this.injector });
  }

  finishAssistantFloatReturn(event: AnimationEvent): void {
    if (event.target === event.currentTarget && event.animationName === 'console-overlay-reveal') {
      this.assistantClosedOn.set(null);
    }
  }

  onAgoEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (this.assistantContext()) {
      if (!this.assistantContextSheet()) this.assistant.closeContext();
    } else if (this.mobileAgoTrigger) {
      event.preventDefault();
      this.closeAgo();
    }
  }

  openPalette(): void {
    this.paletteOpen.set(true);
    this.paletteQuery.set('');
    this.paletteFilter.set('all');
    this.paletteIndex.set(0);
    this.paletteFiltersOpen.set(false);
    this.paletteError.set(false);
    this.paletteProducts.set([]);
    this.paletteProductsLoaded = false;
  }
  async loadSearchProducts(): Promise<void> {
    if (this.paletteLoading()) return;
    this.paletteLoading.set(true);
    this.paletteError.set(false);
    try {
      this.paletteProducts.set(await this.catalog.list());
      this.paletteProductsLoaded = true;
    }
    catch { this.paletteError.set(true); }
    finally { this.paletteLoading.set(false); }
  }
  setSearchFilter(filter: SearchFilter): void {
    this.paletteFilter.set(filter);
    this.paletteFiltersOpen.set(false);
    this.paletteIndex.set(0);
    this.loadCatalogForSearch();
    this.focusPaletteInput();
  }

  closeSearchFilters(event: Event): void {
    if (!this.paletteFiltersOpen()) return;
    event.preventDefault();
    event.stopPropagation();
    this.paletteFiltersOpen.set(false);
    this.focusPaletteInput();
  }

  clearPaletteQuery(): void {
    this.onPaletteQuery('');
    this.focusPaletteInput();
  }

  private focusPaletteInput(): void {
    this.element.nativeElement.querySelector<HTMLInputElement>('#console-search')?.focus();
  }

  private loadCatalogForSearch(): void {
    if (this.paletteOpen() && this.searchShowsCatalog() && !this.paletteProductsLoaded && !this.paletteError()) {
      void this.loadSearchProducts();
    }
  }
  onSearchKey(event: KeyboardEvent): void {
    if (event.isComposing || this.paletteFiltersOpen()) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.openSelectedSearchResult();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || !this.searchResults().length) return;
    if ((event.key === 'Home' || event.key === 'End') && !event.ctrlKey) return;
    event.preventDefault();
    const total = this.searchResults().length;
    this.paletteIndex.set(event.key === 'Home' ? 0 : event.key === 'End' ? total - 1 : (this.activeSearchIndex() + (event.key === 'ArrowDown' ? 1 : -1) + total) % total);
    this.element.nativeElement.querySelector('#search-result-' + this.activeSearchIndex())?.scrollIntoView({ block: 'nearest' });
  }

  openSelectedSearchResult(): void {
    const action = this.selectedSearchResult();
    if (action) this.runPaletteAction(action);
  }

  closeNavigation(): void {
    this.mobileNavOpen.set(false);
  }

  closePalette(): void {
    this.paletteOpen.set(false);
    this.paletteQuery.set('');
  }

  onPaletteQuery(value: string): void {
    this.paletteQuery.set(value);
    this.paletteFiltersOpen.set(false);
    this.paletteIndex.set(0);
    this.loadCatalogForSearch();
  }

  runPaletteAction(action: PaletteAction): void {
    this.paletteRecent.update(recent => [action, ...recent.filter(item => item.path !== action.path)].slice(0, 4));
    this.closePalette();
    if (action.id === 'test-seller') {
      void this.router.navigate(['/seller/profile'], {
        queryParams: { playground: '1' },
      });
      return;
    }
    void this.router.navigateByUrl(action.path);
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    location.href = '/auth/login';
  }
}
