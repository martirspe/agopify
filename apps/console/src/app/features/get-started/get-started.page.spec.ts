import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AccountApiService } from '../../core/api/account-api.service';
import { AgentsApiService } from '../../core/api/agents-api.service';
import { BillingApiService, type PlanUsage } from '../../core/api/billing-api.service';
import { CatalogApiService } from '../../core/api/catalog-api.service';
import { CommerceIntegrationsApiService } from '../../core/api/commerce-integrations-api.service';
import { ConsoleAssistantApiService } from '../../core/api/console-assistant-api.service';
import { IntegrationsApiService } from '../../core/api/integrations-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { MetricsApiService } from '../../core/api/metrics-api.service';
import { OrdersApiService } from '../../core/api/orders-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { ShippingApiService } from '../../core/api/shipping-api.service';
import { StoreApiService } from '../../core/api/store-api.service';
import { TenantsApiService, type BusinessSetup } from '../../core/api/tenants-api.service';
import { ConsoleAssistantLayoutService } from '../../layout/console-assistant-layout.service';
import { GetStartedPage } from './get-started.page';
import { EMPTY, of } from 'rxjs';

const setupDefaults: BusinessSetup = {
  offerKind: null, canManage: true, hasPhysicalProducts: true,
  hasBookableService: false, hasOpenSlot: false, hasPendingBooking: false,
};
const tenants = (overrides?: Partial<BusinessSetup>) => ({
  getSetup: () => of({ ...setupDefaults, ...overrides }),
});

const planUsage = (overrides: Partial<PlanUsage> = {}) => ({
  planStatus: 'ACTIVE',
  integrations: ['store', 'custom_domain'],
  conversationAtLimit: false,
  aiAtLimit: false,
  productAtLimit: false,
  ...overrides,
});

const billing = (overrides?: Partial<PlanUsage>) => ({
  provide: BillingApiService,
  useValue: { getUsage: async () => planUsage(overrides), planUsageUpdates: EMPTY },
});

const assistantStore = {
  memoryEnabled: signal(true),
  conversations: signal([]),
  ready: signal(true),
  ensureLoaded: vi.fn(async () => undefined),
  setMemoryEnabled: vi.fn(async () => undefined),
  reply: vi.fn(async () => ({ text: 'Respuesta', status: 'Respuesta de tu asistente' })),
  replaceConversations: vi.fn(),
  scheduleUpsert: vi.fn(),
  renameConversation: vi.fn(async () => undefined),
  deleteConversation: vi.fn(async () => undefined),
  clearLocal: vi.fn(),
};

async function setup(healthStatus = 'CONNECTED', isActive = true, fail = false, missingSeller = false, usage?: Partial<PlanUsage>, businessSetup?: Partial<BusinessSetup>) {
  const tenantApi = tenants(businessSetup);
  const commerce = { list: vi.fn(async (): Promise<{ status: string; latestSync?: { status: string } }[]> => []) };
  const catalog = { list: vi.fn(async () => {
    if (fail) throw new Error('unavailable');
    return [{ isAvailable: true }];
  }), inventory: vi.fn(async (): Promise<Array<{ stockUnlimited: boolean; stockQty: number | null }>> => []) };
  TestBed.configureTestingModule({ imports: [GetStartedPage], providers: [
    provideRouter([]),
    billing(usage),
    { provide: TenantsApiService, useValue: tenantApi },
    { provide: ConsoleAssistantApiService, useValue: assistantStore },
    { provide: AccountApiService, useValue: { profile: () => ({ business: { name: 'Mi tienda' } }), load: async () => ({ business: { name: 'Mi tienda' } }) } },
    { provide: AgentsApiService, useValue: { getPrimary: async () => {
      if (missingSeller) throw new HttpErrorResponse({ status: 404 });
      return { quality: { score: 240, max: 240 }, isActive, initialMessage: 'Hola', handoffMessage: 'Te atendemos' };
    } } },
    { provide: CatalogApiService, useValue: catalog },
    { provide: MetricsApiService, useValue: { summary: async () => ({
      periodDays: 7, currency: 'PEN', ago: { ordersCreated: 3, paidOrders: 2, revenueCents: 2500 },
    }) } },
    { provide: CommerceIntegrationsApiService, useValue: commerce },
    { provide: MessagingApiService, useValue: { listChannels: async () => [{ type: 'WHATSAPP', healthStatus, externalId: 'qa-channel' }], listConversations: async () => [{}] } },
    { provide: OrdersApiService, useValue: { list: async () => [{}] } },
    { provide: StoreApiService, useValue: { get: async () => ({ storefront: { status: 'PUBLISHED', logoUrl: 'https://cdn.example/logo.png' }, checklist: [], themeStatus: { active: { template: 'classic', version: '1' }, editing: { template: 'classic', version: '1' } } }) } },
    { provide: PaymentsApiService, useValue: { get: async () => ({ connected: true }) } },
    { provide: ShippingApiService, useValue: { get: async () => ({ shippingOriginUbigeo: '150101', pickupEnabled: false, deliveryEnabled: true, carrierRates: { olva: [1] } }) } },
    { provide: IntegrationsApiService, useValue: { getCustomDomain: async () => ({ status: 'active', domain: 'mi-tienda.pe' }) } },
  ] });
  const fixture = TestBed.createComponent(GetStartedPage);
  fixture.detectChanges();
  await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, catalog, tenantApi, commerce };
}

afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('onboarding readiness and recovery', () => {
  it('shows the chat and setup guide without an offer picker', async () => {
    const { fixture } = await setup();
    const home = fixture.nativeElement as HTMLElement;
    expect(home.querySelector('#home-assistant-input')).not.toBeNull();
    expect(home.querySelector('#home-guide-title')).not.toBeNull();
    expect(home.querySelector('[role="group"][aria-label="Tipo de oferta"]')).toBeNull();
  });

  it('offers a schedule without adding shipping tasks for a bookable service', async () => {
    const { page } = await setup('CONNECTED', true, false, false, undefined, {
      offerKind: 'SERVICE', hasBookableService: true,
    });
    expect(page.items()).toContainEqual(expect.objectContaining({
      id: 'appointment', done: false, link: '/appointments', queryParams: { nuevo: '1' },
    }));
    expect(page.items().map(item => item.id)).not.toContain('shipping');
  });
  it('renders the seller score against the API maximum', async () => {
    const { fixture } = await setup('CONNECTED', true, false, false, undefined, { canManage: false });
    expect(fixture.nativeElement.textContent).toContain('240/240 puntos');
    expect(fixture.nativeElement.textContent).not.toContain('/200');
  });

  it('shows the next action only once and keeps completed steps out of the pending list', async () => {
    const { fixture, page } = await setup('DISCONNECTED', true, false, false, undefined, { canManage: false });
    expect(page.nextStepId()).toBe('channel');
    expect(fixture.nativeElement.querySelector('#offer-next-title').textContent).toBe('Conecta WhatsApp');
    expect(fixture.nativeElement.querySelector('#home-cards-title')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Agrega tu primer producto');
    expect(fixture.nativeElement.textContent).not.toContain('Elige el diseño de tu tienda');
    expect(fixture.nativeElement.textContent).toContain('pasos completados');
  });

  it('omits empty attention and results sections', async () => {
    const { fixture, page } = await setup();
    page.conversationTasks.set({ unattended: 0, readyToBuy: 0 });
    page.agoResults.update(state => ({
      ...state,
      summary: state.summary && { ...state.summary, ago: { ordersCreated: 0, paidOrders: 0, revenueCents: 0 } },
    }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#home-attention-title')).toBeNull();
    expect(fixture.nativeElement.querySelector('#home-ago-results-title')).toBeNull();
  });

  it('shows attributed order results on Home', async () => {
    const { fixture } = await setup();
    const panel = fixture.nativeElement.querySelector('[aria-labelledby="home-ago-results-title"]') as HTMLElement;
    expect(Array.from(panel.querySelectorAll('dd')).map(node => node.textContent?.trim()).slice(0, 2))
      .toEqual(['3', '2']);
    expect(panel.textContent).toContain('Importe pagado en PEN');
  });

  it('shows integration incidents without counting intentionally disconnected connections', async () => {
    const { fixture, page, commerce } = await setup();
    commerce.list.mockResolvedValue([
      { status: 'ERROR', latestSync: { status: 'FAILED' } },
      { status: 'REAUTH_REQUIRED' },
      { status: 'CONNECTED', latestSync: { status: 'PARTIAL' } },
      { status: 'DISCONNECTED', latestSync: { status: 'FAILED' } },
      { status: 'CONNECTED', latestSync: { status: 'COMPLETED' } },
    ]);
    await page.loadIntegrationAttention();
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('#home-attention-title')?.closest('section')
      ?.querySelector('a[href="/commerce-integrations"]');
    expect(link?.querySelector('strong')?.textContent).toBe('3');
  });

  it('links only the low stock rows to filtered inventory', async () => {
    const { fixture, page, catalog } = await setup();
    catalog.inventory.mockResolvedValue([
      { stockUnlimited: false, stockQty: 0 },
      { stockUnlimited: false, stockQty: 3 },
      { stockUnlimited: false, stockQty: 4 },
      { stockUnlimited: true, stockQty: null },
    ]);
    await page.loadInventoryAttention();
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('#home-attention-title')?.closest('section')
      ?.querySelector('a[href^="/inventory?stock=low"]');
    expect(link?.querySelector('strong')?.textContent).toBe('2');
  });

  it('puts the first product above the other setup steps when the store is empty', async () => {
    const catalog = { list: vi.fn(async () => []), inventory: async () => [] };
    TestBed.configureTestingModule({ imports: [GetStartedPage], providers: [
      provideRouter([]),
      billing(),
      { provide: ConsoleAssistantApiService, useValue: assistantStore },
      { provide: AccountApiService, useValue: { profile: () => ({ business: { name: 'Mi tienda' } }), load: async () => ({ business: { name: 'Mi tienda' } }) } },
      { provide: TenantsApiService, useValue: tenants({ canManage: false }) },
      { provide: AgentsApiService, useValue: { getPrimary: async () => { throw new HttpErrorResponse({ status: 404 }); } } },
      { provide: CatalogApiService, useValue: catalog },
      { provide: MetricsApiService, useValue: { summary: async () => ({ ago: { ordersCreated: 0 } }) } },
      { provide: CommerceIntegrationsApiService, useValue: { list: async () => [] } },
      { provide: MessagingApiService, useValue: { listChannels: async () => [], listConversations: async () => [] } },
      { provide: OrdersApiService, useValue: { list: async () => [] } },
      { provide: StoreApiService, useValue: { get: async () => ({ storefront: { status: 'DRAFT', logoUrl: null }, checklist: [], themeStatus: { active: { template: 'classic', version: '1' }, editing: { template: 'classic', version: '1' } } }) } },
      { provide: PaymentsApiService, useValue: { get: async () => ({ connected: false }) } },
      { provide: ShippingApiService, useValue: { get: async () => ({ shippingOriginUbigeo: null, pickupEnabled: false, deliveryEnabled: false, carrierRates: null }) } },
      { provide: IntegrationsApiService, useValue: { getCustomDomain: async () => ({ status: 'none', domain: null }) } },
    ] });
    const fixture = TestBed.createComponent(GetStartedPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#offer-next-title').textContent).toBe('Agrega tu primer producto');
    const links = Array.from(fixture.nativeElement.querySelectorAll('.home-guide .home-task')) as HTMLElement[];
    expect(links.slice(0, 4).map((link) => link.querySelector('span.tw\\:font-semibold')?.textContent?.trim())).toEqual([
      'Elige el diseño de tu tienda',
      'Configura los pagos',
      'Obtén un dominio personalizado',
      'Revisa las tarifas de envío',
    ]);
    expect(fixture.nativeElement.textContent).toContain('Abrir la guía de configuración');
  });

  it('treats a missing seller as an incomplete step rather than a failed dashboard', async () => {
    const { page } = await setup('CONNECTED', true, false, true);
    expect(page.errorMessage()).toBeNull();
    expect(page.agentReady()).toBe(false);
    expect(page.nextStepId()).toBe('seller');
    expect(page.progressPercent()).toBe(89);
  });

  it('keeps store and domain recommendations out of a plan without those integrations', async () => {
    const { fixture, page } = await setup('DISCONNECTED', true, false, false, { integrations: [] });
    expect(page.items().map(item => item.id)).not.toContain('theme');
    expect(page.items().map(item => item.id)).not.toContain('domain');
    expect(page.nextStepId()).toBe('channel');
    expect(fixture.nativeElement.querySelector('#home-welcome-title').textContent.trim()).toContain('Hola, Mi tienda');
  });

  it('hides the prompts to connect and test when the plan cannot start conversations', async () => {
    const { fixture } = await setup('DISCONNECTED', true, false, false, {
      integrations: [], conversationAtLimit: true,
    }, { canManage: false });
    expect(fixture.nativeElement.textContent).not.toContain('Conectar WhatsApp');
    expect(fixture.nativeElement.textContent).not.toContain('Probar Ago');
  });
  it.each(['PENDING', 'DEGRADED', 'DISCONNECTED'])('does not treat %s with an external ID as ready', async (health) => {
    const { page } = await setup(health);
    expect(page.progressPercent()).toBe(89);
    expect(page.channelReady()).toBe(false);
    expect(page.readyToSell()).toBe(false);
  });

  it('requires an active seller before announcing readiness', async () => {
    const { page } = await setup('CONNECTED', false);
    expect(page.agentReady()).toBe(false);
    expect(page.readyToSell()).toBe(false);
  });

  it('hides unknown progress on a failed request and recovers from the visible retry', async () => {
    const { fixture, page, catalog } = await setup('CONNECTED', true, true, false, undefined, { canManage: false });
    expect(fixture.nativeElement.querySelector('progress')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('0%');
    expect(fixture.nativeElement.textContent).not.toContain('Agrega tu primer producto');
    catalog.list.mockResolvedValue([{ isAvailable: true }]);
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    fixture.detectChanges();
    expect(page.errorMessage()).toBeNull();
    expect(page.readyToSell()).toBe(true);
    const progress = (fixture.nativeElement as HTMLElement).querySelector('progress')!;
    expect(progress.value).toBe(progress.max);
    expect(progress.max).toBe(page.items().length);
    expect(progress.getAttribute('aria-valuetext')).toBe(`${page.items().length} de ${page.items().length} pasos completados`);
  });

  it('completes a home assistant request through the shell-owned assistant', async () => {
    const { fixture, page } = await setup('CONNECTED', true, false, false, undefined, { offerKind: 'PRODUCT' });
    const assistant = TestBed.inject(ConsoleAssistantLayoutService);

    page.prompt.set('Ayúdame a empezar');
    fixture.detectChanges();
    const home = fixture.nativeElement as HTMLElement;
    const send = home.querySelector<HTMLButtonElement>('form[aria-label="Ago"] ds-button button[aria-label="Enviar"]')!;
    expect(send.type).toBe('submit');
    send.click();

    expect(assistant.open()).toBe(true);
    await vi.waitFor(() => expect(assistant.drafting()).toBe(false));
    expect(assistant.drafting()).toBe(false);
    expect(assistant.messages()).toHaveLength(2);
    expect(assistant.messages()[1]?.role).toBe('assistant');
  });

  it('shows contextual examples inside the empty composer and hides them while composing a message', async () => {
    const { fixture, page } = await setup('CONNECTED', true, false, false, undefined, { offerKind: 'SERVICE' });
    const home = fixture.nativeElement as HTMLElement;
    const title = home.querySelector('#home-welcome-title');
    expect(Array.from(title?.children ?? [], element => element.textContent?.trim())).toEqual([
      'Hola, Mi tienda', '¿En qué te ayudo hoy?',
    ]);
    const hints = home.querySelector('.ac__hints')!;
    expect(hints.getAttribute('aria-hidden')).toBe('true');
    expect(hints.textContent).toContain('Ayúdame a describir mi servicio');
    const textarea = home.querySelector<HTMLTextAreaElement>('#home-assistant-input')!;
    expect(textarea.value).toBe('');
    textarea.value = 'Mi consulta';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(page.prompt()).toBe('Mi consulta');
    expect(hints.classList.contains('ac__hints--hidden')).toBe(true);
  });
});
