import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AccountApiService } from '../../core/api/account-api.service';
import { AgentsApiService } from '../../core/api/agents-api.service';
import { BillingApiService, type PlanUsage } from '../../core/api/billing-api.service';
import { CatalogApiService } from '../../core/api/catalog-api.service';
import { ConsoleAssistantApiService } from '../../core/api/console-assistant-api.service';
import { IntegrationsApiService } from '../../core/api/integrations-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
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
  chooseOffer: vi.fn(async (_kind: string) => undefined),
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
  const catalog = { list: vi.fn(async () => {
    if (fail) throw new Error('unavailable');
    return [{ isAvailable: true }];
  }) };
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
  return { fixture, page: fixture.componentInstance, catalog, tenantApi };
}

afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('onboarding readiness and recovery', () => {
  it('saves the first offer choice and switches to the digital checklist', async () => {
    const { fixture, page, tenantApi } = await setup();
    const home = fixture.nativeElement as HTMLElement;
    expect(home.querySelector('#offer-guide-title')?.textContent).toBe('¿Qué quieres ofrecer primero?');
    expect(home.querySelector('#home-assistant-input')).toBeNull();
    expect(home.querySelector('#home-guide-title')).toBeNull();

    const digital = Array.from(home.querySelectorAll<HTMLButtonElement>('.home-offer button'))
      .find(button => button.textContent?.trim() === 'Producto digital')!;
    tenantApi.chooseOffer.mockRejectedValueOnce(new Error('unavailable'));
    digital.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(home.querySelector('[role="alert"]')?.textContent).toContain('No pudimos guardar tu elección');
    expect(home.querySelector('#home-assistant-input')).toBeNull();

    digital.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tenantApi.chooseOffer).toHaveBeenCalledWith('DIGITAL');
    expect(document.activeElement).toBe(home.querySelector('#offer-guide-title'));
    expect(home.querySelector('#offer-guide-title')?.textContent).toBe('Producto digital');
    expect(home.querySelector('#home-assistant-input')).not.toBeNull();
    expect(home.querySelector('#offer-next-title')?.textContent).toBe('Agrega tu primer producto digital');
    expect(page.nextItem()?.queryParams).toEqual({ nuevo: 'digital' });
    expect(page.items().map(item => item.id)).not.toContain('shipping');

    home.querySelector<HTMLButtonElement>('button[aria-label="Cambiar tipo de oferta"]')!.click();
    fixture.detectChanges();
    expect(home.querySelector('.home-offer [role="group"] button[aria-pressed="true"]')?.textContent?.trim()).toBe('Producto digital');
    home.querySelector<HTMLButtonElement>('.home-offer [role="group"] button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(home.querySelector('#offer-guide-title')?.textContent).toBe('Producto físico');
    expect(home.querySelector('#offer-next-title')?.textContent).toBe('Agrega tu primer producto físico');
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

  it('puts the first product above the other setup steps when the store is empty', async () => {
    const catalog = { list: vi.fn(async () => []) };
    TestBed.configureTestingModule({ imports: [GetStartedPage], providers: [
      provideRouter([]),
      billing(),
      { provide: ConsoleAssistantApiService, useValue: assistantStore },
      { provide: AccountApiService, useValue: { profile: () => ({ business: { name: 'Mi tienda' } }), load: async () => ({ business: { name: 'Mi tienda' } }) } },
      { provide: TenantsApiService, useValue: tenants({ canManage: false }) },
      { provide: AgentsApiService, useValue: { getPrimary: async () => { throw new HttpErrorResponse({ status: 404 }); } } },
      { provide: CatalogApiService, useValue: catalog },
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
    const links = Array.from(fixture.nativeElement.querySelectorAll('.home-task')) as HTMLElement[];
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
    expect(fixture.nativeElement.querySelector('#home-welcome-title').textContent.trim()).toBe('Mi tienda');
  });

  it('hides the prompts to connect and test when the plan cannot start conversations', async () => {
    const { fixture } = await setup('DISCONNECTED', true, false, false, {
      integrations: [], conversationAtLimit: true,
    }, { canManage: false });
    expect(fixture.nativeElement.textContent).not.toContain('Conectar WhatsApp');
    expect(fixture.nativeElement.textContent).not.toContain('Probar Ago Atención');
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
    expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('0%');
    expect(fixture.nativeElement.textContent).not.toContain('Agrega tu primer producto');
    catalog.list.mockResolvedValue([{ isAvailable: true }]);
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    fixture.detectChanges();
    expect(page.errorMessage()).toBeNull();
    expect(page.readyToSell()).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('100');
  });

  it('completes a home assistant request through the shell-owned assistant', async () => {
    const { fixture, page } = await setup('CONNECTED', true, false, false, undefined, { offerKind: 'PRODUCT' });
    const assistant = TestBed.inject(ConsoleAssistantLayoutService);

    page.prompt.set('Ayúdame a empezar');
    fixture.detectChanges();
    const home = fixture.nativeElement as HTMLElement;
    const send = home.querySelector<HTMLButtonElement>('form[aria-label="Ago Asistente"] ds-button button[aria-label="Enviar"]')!;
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
