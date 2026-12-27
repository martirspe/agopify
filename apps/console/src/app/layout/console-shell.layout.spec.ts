import { Component, TemplateRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';
import { AccountApiService } from '../core/api/account-api.service';
import { BillingApiService, type PlanStatus, type PlanUsage } from '../core/api/billing-api.service';
import { OrdersApiService } from '../core/api/orders-api.service';
import { LiveApiService } from '../core/api/live-api.service';
import { ConsoleAssistantApiService } from '../core/api/console-assistant-api.service';
import { AuthApiService } from '../core/auth/auth-api.service';
import { IntegrationsStateService } from '../core/integrations/integrations-state.service';
import type { IntegrationKey } from '../core/api/billing-api.service';
import { ConsoleShellLayout } from './console-shell.layout';
import { CatalogApiService } from '../core/api/catalog-api.service';
import { TenantsApiService } from '../core/api/tenants-api.service';
import { isContextLinkActive, contextForUrl } from './console-context';

@Component({ template: '<ng-template #help><p>Contexto del hilo de prueba</p></ng-template>' })
class RouteContent {
  readonly help = viewChild.required<TemplateRef<unknown>>('help');
}

const assistantStore = {
  memoryEnabled: signal(true),
  conversations: signal([]),
  ready: signal(true),
  ensureLoaded: vi.fn(async () => undefined),
  setMemoryEnabled: vi.fn(async () => undefined),
  replaceConversations: vi.fn(),
  scheduleUpsert: vi.fn(),
  renameConversation: vi.fn(async () => undefined),
  deleteConversation: vi.fn(async () => undefined),
  clearLocal: vi.fn(),
  reply: vi.fn(async () => ({ text: 'Esta es la respuesta de Ago.', status: '' })),
};

async function setup(planStatus: PlanStatus = 'ACTIVE', isManager = true, entry = '/products', planTier: PlanUsage['planTier'] = 'SCALE') {
  const getUsage = vi.fn(async () => ({ planStatus, planTier }));
  const planUsageUpdates = new Subject<Pick<PlanUsage, 'planStatus' | 'planTier'>>();
  const setupChanges = new Subject<void>();
  const orderChanges = new Subject<void>();
  const countNew = vi.fn(() => of({ count: 0 }));
  const activeStoreIntegration = signal<IntegrationKey | null>(null);
  const sessionChanges$ = new Subject<void>();
  const activeSession = vi.fn(() => of<{ id: string | null }>({ id: null }));
  const businessSetup = { hasPhysicalProducts: true, hasBookableService: false, hasPendingBooking: false };
  TestBed.configureTestingModule({
    imports: [ConsoleShellLayout],
    providers: [
      provideRouter([{ path: '**', component: RouteContent }]),
      { provide: AccountApiService, useValue: { profile: signal({ fullName: 'Operador de prueba', email: 'qa@example.test', business: { name: 'Negocio de prueba' } }), load: async () => undefined } },
      { provide: AuthApiService, useValue: { logout: vi.fn(), isManager: () => isManager } },
      { provide: CatalogApiService, useValue: { list: async () => [] } },
      { provide: TenantsApiService, useValue: { setupChanges, getSetup: () => of({ ...businessSetup }) } },
      { provide: BillingApiService, useValue: { getUsage, planUsageUpdates } },
      { provide: OrdersApiService, useValue: { countNew, orderChanges } },
      { provide: LiveApiService, useValue: { activeSession, sessionChanges$ } },
      { provide: IntegrationsStateService, useValue: { isActive: (key: string) => key === 'store' || key === activeStoreIntegration(), refresh: async () => undefined } },
      { provide: ConsoleAssistantApiService, useValue: assistantStore },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(entry);
  const fixture = TestBed.createComponent(ConsoleShellLayout);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, router, planUsageUpdates, setupChanges, businessSetup, countNew, orderChanges, activeStoreIntegration, activeSession, sessionChanges$ };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  assistantStore.reply.mockClear();
});

describe('console navigation', () => {
  it('shows the TikTok shortcut only while a session is active', async () => {
    const { fixture, activeStoreIntegration, activeSession, sessionChanges$ } = await setup();
    const rail: HTMLElement = fixture.nativeElement.querySelector('#console-navigation');
    const shortcut = () => rail.querySelector('a[href="/channels/tiktok-live/active"]');

    expect(activeSession).not.toHaveBeenCalled();
    activeStoreIntegration.set('tiktok_live');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(shortcut()).toBeNull();
    expect(rail.querySelector('a[href="/channels/tiktok-live"]')).toBeNull();

    activeSession.mockReturnValueOnce(of({ id: 'session-1' }));
    sessionChanges$.next();
    fixture.detectChanges();
    expect(shortcut()?.textContent).toContain('En vivo');

    sessionChanges$.next();
    fixture.detectChanges();
    expect(shortcut()).toBeNull();
  });

  it.each([
    ['tracking', '/tracking', 'Analítica de la tienda', 'pixel'],
    ['custom_domain', '/domain', 'Dominio propio', 'dominio'],
  ] as const)('keeps %s in search without adding a sidebar link', async (key, path, label, query) => {
    const { fixture, activeStoreIntegration } = await setup('ACTIVE', true, path);
    const nav: HTMLElement = fixture.nativeElement.querySelector('#console-navigation');
    const links = () => nav.querySelectorAll(`a[href="${path}"]`);
    expect(links()).toHaveLength(0);

    activeStoreIntegration.set(key);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(links()).toHaveLength(0);
    expect(fixture.componentInstance.currentLocation()).toEqual({ group: 'Tienda web', label });
    expect(fixture.componentInstance.filteredPalette().filter(action => action.path === path)).toHaveLength(1);
    fixture.componentInstance.paletteQuery.set(query);
    expect(fixture.componentInstance.filteredPalette().filter(action => action.path === path)).toHaveLength(1);
  });

  it('updates the orders badge and announces the exact total', async () => {
    const { fixture, countNew, orderChanges } = await setup('ACTIVE', true, '/orders');
    const root: HTMLElement = fixture.nativeElement;
    const badge = () => root.querySelector('app-console-navigation-links [class~="tw:console-nav-count"]');
    expect(badge()).toBeNull();
    countNew.mockReturnValueOnce(of({ count: 124 }));
    orderChanges.next();
    fixture.detectChanges();
    expect(badge()?.textContent?.trim()).toBe('99+');
    expect(badge()?.closest('a')?.getAttribute('aria-label')).toBe('Pedidos, 124 pedidos nuevos');
    orderChanges.next();
    fixture.detectChanges();
    expect(badge()).toBeNull();
  });

  it('removes the floating composer when its dock opens and restores it when the dock closes', async () => {
    const { fixture } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    const composer = () => root.querySelector('#console-assistant-float-input');
    const open = root.querySelector<HTMLButtonElement>('button[aria-label="Abrir panel del asistente"]')!;

    expect(composer()).not.toBeNull();
    open.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(composer()).toBeNull();
    expect(root.querySelector('.assistant-panel--after-composer')).not.toBeNull();
    expect(document.activeElement).toBe(root.querySelector('#assistant-panel-input'));

    root.querySelector<HTMLButtonElement>('button[aria-label="Cerrar Ago"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(composer()).not.toBeNull();
    expect(root.querySelector('.assistant-panel--after-composer')).toBeNull();
    expect(composer()?.closest('.console-assistant-returning')).not.toBeNull();
  });

  it('opens the existing command palette from the mobile dock', async () => {
    const { fixture } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    const dock = root.querySelector('nav[aria-label="Navegación rápida"]')!;
    const search = dock.querySelector<HTMLButtonElement>('button[aria-label="Buscar páginas y acciones"]')!;
    expect(search.getAttribute('aria-expanded')).toBe('false');

    search.click();
    fixture.detectChanges();

    expect(search.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('dialog[aria-labelledby="palette-title"] input[role="combobox"]')).not.toBeNull();
  });

  it('marks the current mobile destination and opens the full navigation menu', async () => {
    const { fixture, router } = await setup('ACTIVE', true, '/products?q=demo');
    const root: HTMLElement = fixture.nativeElement;
    const dock = root.querySelector('nav[aria-label="Navegación rápida"]')!;
    await fixture.whenStable();
    expect(dock.querySelector('[aria-current="page"]')?.getAttribute('aria-label')).toBe('Productos');

    await router.navigateByUrl('/orders');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dock.querySelector('[aria-current="page"]')?.getAttribute('aria-label')).toBe('Pedidos');
    expect(root.querySelector('header[class~="tw:console-mobile-header"]')).toBeNull();

    const menu = dock.querySelector<HTMLButtonElement>('button[aria-label="Abrir navegación"]')!;
    menu.click();
    fixture.detectChanges();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('dialog[aria-label="Navegación de consola"]')).not.toBeNull();
  });

  it('keeps global navigation available in the mobile conversation workspace', async () => {
    const { fixture } = await setup('ACTIVE', true, '/messages');
    expect(fixture.nativeElement.querySelector('nav[aria-label="Navegación rápida"]')).not.toBeNull();
  });

  it('opens Ago from the mobile dock and returns focus on Escape', async () => {
    const { fixture } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    const ago = root.querySelector<HTMLButtonElement>('button[aria-label="Abrir Ago"]')!;
    ago.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const input = root.querySelector('#assistant-panel-input')!;
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(root.querySelector('#console-assistant-panel')).toBeNull();
    expect(document.activeElement).toBe(ago);
  });

  it('gives the inbox the full frame even when the global assistant was open', async () => {
    const { fixture, router } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentInstance.assistant.openPanel('dock');
    fixture.detectChanges();
    expect(root.querySelector('app-home-assistant-panel')).not.toBeNull();
    await router.navigateByUrl('/messages?conversation=qa');
    fixture.detectChanges();
    expect(root.querySelector('.tw\\:console-assistant-float')).toBeNull();
    expect(root.querySelector('app-home-assistant-panel')).toBeNull();
    expect(root.querySelector('[data-assistant-dock]')).toBeNull();
  });

  it('resizes the dock and workspace together from the keyboard', async () => {
    const { fixture } = await setup('ACTIVE', true, '/products');
    fixture.componentInstance.assistant.openPanel('dock');
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const separator = root.querySelector('[role="separator"][aria-controls="console-assistant-panel"]')!;
    separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', cancelable: true }));
    fixture.detectChanges();

    expect(separator.getAttribute('aria-valuenow')).toBe('320');
    expect(root.querySelector<HTMLElement>('app-console-workspace')?.style.getPropertyValue('--ds-console-assistant-width')).toContain('320px');
    expect(root.querySelector('[data-assistant-dock]')).not.toBeNull();
  });

  it('opens inbox help once in the shell dock, outside the inbox frame', async () => {
    const { fixture } = await setup('ACTIVE', true, '/messages');
    const root: HTMLElement = fixture.nativeElement;
    const content = TestBed.createComponent(RouteContent);
    content.detectChanges();
    const onClose = vi.fn();
    fixture.componentInstance.assistant.openContext(content.componentInstance.help(), onClose);
    fixture.detectChanges();

    const frame = root.querySelector('.tw\\:console-frame')!;
    const panel = root.querySelector('app-home-assistant-panel#console-assistant-panel')!;
    expect(root.querySelectorAll('app-home-assistant-panel')).toHaveLength(1);
    expect(frame.hasAttribute('data-assistant-dock')).toBe(true);
    expect(frame.contains(panel)).toBe(false);
    expect(panel.querySelector('.assistant-panel--dock')?.textContent).toContain('Contexto del hilo de prueba');
    panel.querySelector<HTMLButtonElement>('[aria-label="Cerrar ayuda de Ago"]')!.click();
    fixture.detectChanges();
    expect(onClose).toHaveBeenCalledWith(true);
    expect(frame.hasAttribute('data-assistant-dock')).toBe(false);
    expect(root.querySelector('app-home-assistant-panel')).toBeNull();
  });

  it('preserves the same destinations and icon elements when changing sidebar width', async () => {
    const { fixture, router } = await setup('ACTIVE', true, '/inventory?stock=low');
    const navigation = fixture.nativeElement.querySelector('#console-navigation nav') as HTMLElement;
    const link = (path: string) => navigation.querySelector(`a[href="${path}"]`);

    expect(link('/products')?.getAttribute('aria-expanded')).toBe('true');
    expect(link('/products')?.hasAttribute('aria-current')).toBe(false);
    expect(link('/inventory')?.getAttribute('aria-current')).toBe('page');
    expect(link('/products')?.parentElement?.classList.contains('tw:console-nav-inline-branch')).toBe(true);
    expect(link('/products/collections')?.closest('ul')?.getAttribute('aria-label')).toBe('Productos');
    expect(link('/settings/shipping')).toBeNull();

    await router.navigateByUrl('/orders/drafts');
    fixture.detectChanges();
    expect(link('/inventory')).toBeNull();
    expect(link('/orders')?.getAttribute('aria-expanded')).toBe('true');
    expect(link('/orders')?.parentElement?.classList.contains('tw:console-nav-inline-branch')).toBe(true);
    expect(link('/orders/drafts')?.getAttribute('aria-current')).toBe('page');
    expect(link('/settings/shipping')).toBeNull();

    const icons = Array.from(navigation.querySelectorAll('a:not([class~="tw:console-nav-child"]) > ds-icon'));
    fixture.componentInstance.toggleNavigation();
    fixture.detectChanges();
    const compactIcons = Array.from(navigation.querySelectorAll('a > ds-icon'));
    expect(link('/orders')?.parentElement?.classList.contains('tw:console-nav-inline-branch')).toBe(false);
    expect(compactIcons).toHaveLength(icons.length);
    compactIcons.forEach((icon, index) => expect(icon).toBe(icons[index]));
    expect(link('/inventory')?.closest('[popover]')).not.toBeNull();
    expect(link('/orders')?.getAttribute('aria-expanded')).toBe('false');
    expect(link('/orders')?.hasAttribute('data-branch-active')).toBe(true);
    expect(link('/orders/drafts')?.getAttribute('aria-current')).toBe('page');
    expect(link('/orders/drafts')?.closest('[popover]')).not.toBeNull();
  });

  it('uses live capabilities for specialized links and keeps pending appointments accessible', async () => {
    const { fixture, setupChanges, businessSetup } = await setup();
    fixture.componentInstance.paletteQuery.set('envios');
    expect(fixture.componentInstance.filteredPalette()).toContainEqual(expect.objectContaining({ path: '/settings/shipping' }));
    const paths = () => fixture.componentInstance.navGroups().flatMap(group => group.items.map(item => item.path));
    expect(paths()).not.toContain('/appointments');
    expect(paths()).toContain('/inventory');
    businessSetup.hasPhysicalProducts = false;
    businessSetup.hasBookableService = true;
    setupChanges.next();
    expect(paths()).toContain('/appointments');
    expect(paths()).not.toContain('/inventory');
    expect(fixture.componentInstance.filteredPalette()).toEqual([]);
    businessSetup.hasBookableService = false;
    businessSetup.hasPendingBooking = true;
    setupChanges.next();
    expect(paths()).toContain('/appointments');
  });
  it('offers text files, new conversations and history in the floating chat menu', async () => {
    const { fixture } = await setup();
    const trigger = fixture.nativeElement.querySelector('app-assistant-composer button[aria-label="Opciones del chat"]') as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    trigger.click();
    fixture.detectChanges();
    const actions = fixture.nativeElement.querySelectorAll('app-assistant-composer .ac__plus-menu [role="menuitem"]') as NodeListOf<HTMLButtonElement>;
    expect(actions).toHaveLength(3);
    expect(actions[0]?.textContent).toContain('Agregar texto de un archivo');
    expect(actions[1]?.textContent).toContain('Nueva conversación');
    expect(actions[2]?.textContent).toContain('Conversaciones anteriores');
    expect(actions[0]?.disabled).toBe(false);
    expect(actions[1]?.disabled).toBe(false);
    actions[1]?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.assistant.open()).toBe(true);
    expect(fixture.componentInstance.assistant.mode()).toBe('full');
    expect(fixture.nativeElement.querySelector('#assistant-panel-title')?.textContent).toBe('Ago');
  });

  it('opens recent conversations from the panel header and restores focus on return', async () => {
    const { fixture } = await setup();
    fixture.componentInstance.assistant.openPanel('dock');
    fixture.detectChanges();
    const recent = () => fixture.nativeElement.querySelector('.assistant-panel__recent-btn') as HTMLButtonElement;
    expect(recent().textContent?.trim()).toBe('Recientes');
    recent().click();
    fixture.detectChanges();
    await fixture.whenStable();
    const back = fixture.nativeElement.querySelector('[aria-label="Volver al chat"]') as HTMLButtonElement;
    expect(document.activeElement).toBe(back);
    expect(fixture.nativeElement.querySelector('#assistant-panel-title')?.textContent).toBe('Conversaciones de Ago');
    back.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(recent());
    expect(fixture.componentInstance.assistant.dockOpen()).toBe(true);
  });

  it('adds file content to the draft without sending it', async () => {
    const { fixture } = await setup();
    const assistant = fixture.componentInstance.assistant;
    assistant.prompt.set('Resume este catálogo');
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('app-assistant-composer input[type="file"]') as HTMLInputElement;
    const file = { name: 'catalogo.csv', size: 20, text: async () => 'SKU,Stock\nAGO,5' };
    Object.defineProperty(input, 'files', { value: { item: () => file } });
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(assistant.prompt()).toBe('Resume este catálogo\n\nSKU,Stock\nAGO,5');
    expect(assistantStore.reply).not.toHaveBeenCalled();
  });

  it('keeps dictation as a draft and sends a voice turn only after confirmation', async () => {
    type RecognitionResult = { resultIndex: number; results: Array<{ isFinal: boolean; 0: { transcript: string } }> };
    let recognition: { onresult?: (event: RecognitionResult) => void };
    class SpeechRecognitionStub {
      onresult?: (event: RecognitionResult) => void;
      start() { recognition = this; }
      stop() {}
      abort() {}
    }
    class UtteranceStub {
      constructor(readonly text: string) {}
    }
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal('SpeechRecognition', SpeechRecognitionStub);
    vi.stubGlobal('SpeechSynthesisUtterance', UtteranceStub);
    vi.stubGlobal('speechSynthesis', { speak, cancel });
    const { fixture } = await setup();
    const assistant = fixture.componentInstance.assistant;
    const click = (label: string) => {
      const button = fixture.nativeElement.querySelector(`app-assistant-composer button[aria-label="${label}"]`) as HTMLButtonElement;
      button.click();
      fixture.detectChanges();
    };
    const say = (transcript: string) => recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript } }] });

    click('Dictar');
    say('Borrador dictado');
    assistant.confirmDictation();
    expect(assistant.prompt()).toBe('Borrador dictado');
    expect(assistantStore.reply).not.toHaveBeenCalled();
    fixture.detectChanges();
    const actions = fixture.nativeElement.querySelector('.ac--floating .ac__actions') as HTMLElement;
    expect(actions.querySelector('button[aria-label="Dictar"]')).not.toBeNull();
    expect(actions.querySelector('button[aria-label="Enviar"]')).not.toBeNull();
    expect(actions.querySelector('button[aria-label="Hablar con Ago"]')).toBeNull();

    assistant.prompt.set('');
    fixture.detectChanges();
    click('Hablar con Ago');
    const panel: HTMLElement = fixture.nativeElement.querySelector('#console-assistant-panel');
    expect(panel.querySelector('section[aria-label="Hablar con Ago"]')).not.toBeNull();
    expect(panel.querySelector('.voice-dialog__avatar.is-listening')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('dialog[aria-label="Hablar con Ago"]')).toBeNull();
    const header = panel.querySelector('.assistant-panel__header')!;
    expect(header.querySelector('[aria-label="Configuración de memoria"]')).not.toBeNull();
    expect(header.querySelector('[aria-label="Cerrar Ago"]')).not.toBeNull();
    header.querySelector<HTMLButtonElement>('[aria-label="Ampliar al tamaño del área principal"]')!.click();
    fixture.detectChanges();
    expect(assistant.fullOpen()).toBe(true);
    header.querySelector<HTMLButtonElement>('[aria-label="Mostrar como panel"]')!.click();
    fixture.detectChanges();
    expect(assistant.dockOpen()).toBe(true);
    say('Ayúdame con mis productos');
    expect(assistantStore.reply).not.toHaveBeenCalled();
    fixture.detectChanges();
    panel.querySelector<HTMLButtonElement>('button[aria-label="Enviar a Ago"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(panel.querySelector('.assistant-panel__header')).toBe(header);
    expect(document.activeElement).toBe(header.querySelector('#assistant-panel-title'));
    expect(assistantStore.reply).toHaveBeenCalledWith('Ayúdame con mis productos', [], 'products');
    expect(assistant.dockOpen()).toBe(true);
    await vi.waitFor(() => expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'Esta es la respuesta de Ago.', lang: 'es-PE' })));
    assistant.close();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('closes the compact chat menu after an outside click or Escape', async () => {
    const { fixture } = await setup();
    const trigger = fixture.nativeElement.querySelector('app-assistant-composer button[aria-label="Opciones del chat"]') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.assistant.plusOpen()).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.assistant.plusOpen()).toBe(false);
    trigger.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.assistant.plusOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('opens reactivation for a manager on entry and leaves subsequent navigation available', async () => {
    const { fixture, router, planUsageUpdates } = await setup('EXPIRED');
    await vi.waitFor(() => expect(router.url).toBe('/plans'));
    expect(fixture.componentInstance.subscriptionNotice()).toBeNull();
    expect(fixture.componentInstance.quotaWarning()).toBeNull();
    planUsageUpdates.next({ planStatus: 'ACTIVE', planTier: 'SCALE' });
    expect(fixture.componentInstance.canReactivate()).toBe(false);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/');
    expect(fixture.componentInstance.isHome()).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('header[class~="tw:console-mobile-header"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('nav[aria-label="Navegación rápida"] button[aria-label="Abrir navegación"]')).not.toBeNull();
  });

  it('explains how an agent can request reactivation without redirecting', async () => {
    const { fixture, router } = await setup('EXPIRED', false, '/');
    expect(router.url).toBe('/');
    expect(fixture.componentInstance.quotaWarning()?.message).toContain('propietario');
    expect(fixture.componentInstance.canReactivate()).toBe(false);
  });

  it('keeps destinations named and reachable when collapsed, and expands again', async () => {
    const { fixture } = await setup();
    const nav = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    expect(nav.querySelector('[aria-label="Contraer navegación"] ds-icon')?.getAttribute('name')).toBe('panelLeft');
    (nav.querySelector('[aria-label="Contraer navegación"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Expandir navegación');
    expect(nav.querySelectorAll('[data-nav-toggle]')).toHaveLength(1);
    expect(nav.querySelector('[aria-label="Expandir navegación"] ds-icon[name="panelRight"]')).not.toBeNull();
    expect(nav.querySelector('[data-nav-toggle]')?.parentElement?.querySelector('a[aria-label="Agopify"]')).toBeNull();
    const product = nav.querySelector('a[href="/products"]') as HTMLAnchorElement;
    expect(product.getAttribute('aria-label')).toBe('Productos');
    expect(product.querySelector('span')?.getAttribute('aria-hidden')).toBe('true');
    const inventory = nav.querySelector('a[href="/inventory"]') as HTMLAnchorElement;
    expect(inventory.textContent?.trim()).toBe('Inventario');
    expect(inventory.closest('[popover]')).toBe(product.nextElementSibling);
    (nav.querySelector('[aria-label="Expandir navegación"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Contraer navegación');
    expect(nav.textContent).toContain('Productos');
    expect(nav.querySelector('[aria-label="Contraer navegación"]')).not.toBeNull();
  });

  it('expands the store branch inside the main navigation', async () => {
    const { fixture, router } = await setup();
    await router.navigateByUrl('/store');
    fixture.detectChanges();
    await fixture.whenStable();
    const global = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    const contextual = fixture.nativeElement.querySelector('aside[aria-label="Ajustes de sección"]') as HTMLElement;
    expect(contextual).toBeNull();
    expect(global.querySelector('a[href="/store"]')?.getAttribute('aria-expanded')).toBe('true');
    expect(global.querySelector('ul ul a[href="/store?seccion=preferencias"]')?.textContent).toContain('Preferencias');
    expect(global.querySelector('a[href="/domain"]')).toBeNull();
    expect(global.querySelector('a[href="/tracking"]')).toBeNull();
    expect(global.querySelector('a[href="/store?seccion=identidad"]')).toBeNull();
  });

  it('keeps inventory as an independent operational destination', async () => {
    const { fixture, router } = await setup();
    await router.navigateByUrl('/inventory');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const nav = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    expect(nav.querySelector('a[href="/products"]')?.getAttribute('aria-current')).toBeNull();
    expect(nav.querySelector('a[href="/inventory"]')?.getAttribute('aria-current')).toBe('page');
    expect(fixture.componentInstance.currentLocation().label).toBe('Inventario');
    expect(fixture.componentInstance.contentHref()).toBe('/inventory#console-main');
  });

  it('navigates to inventory from the active branch of the rail', async () => {
    const { fixture } = await setup();
    const router = TestBed.inject(Router);
    const nav = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    (nav.querySelector('[data-nav-toggle]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    const inventory = nav.querySelector('a[href="/inventory"]') as HTMLAnchorElement;
    inventory.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/inventory');
    expect(inventory.getAttribute('aria-current')).toBe('page');
    expect(nav.querySelectorAll('nav button')).toHaveLength(0);
    expect(nav.querySelectorAll('[class~="tw:console-nav-branch"]')).toHaveLength(0);
    expect(inventory.closest('[popover]')).not.toBeNull();
    (nav.querySelector('[data-nav-toggle]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(nav.querySelector('ul ul a[href="/inventory"]')?.getAttribute('aria-current')).toBe('page');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Contraer navegación');
  });

  it('hides Marketing in Crece and shows it when the plan switches to Escala', async () => {
    const { fixture, planUsageUpdates } = await setup('ACTIVE', true, '/products', 'GROW');
    const marketingLink = () => fixture.nativeElement.querySelector('#console-navigation a[href="/marketing"]');
    expect(marketingLink()).toBeNull();

    planUsageUpdates.next({ planStatus: 'ACTIVE', planTier: 'SCALE' });
    fixture.detectChanges();
    expect(marketingLink()).not.toBeNull();
  });

  it('places daily operations and results before configuration and uses dividers in the rail', async () => {
    const { fixture } = await setup();
    const nav = fixture.nativeElement.querySelector('#console-navigation nav') as HTMLElement;
    const groups = Array.from(nav.children);
    expect(groups).toHaveLength(3);
    for (const [index, label, routes] of [
      [0, undefined, ['/', '/orders', '/products', '/products/collections', '/inventory', '/messages', '/customers', '/marketing', '/discounts', '/metrics', '/store']],
      [1, 'Configurar a Ago', ['/seller']],
      [2, 'Conexiones', ['/channels', '/payments', '/integrations']],
    ] as const) {
      expect(groups[index].querySelector('p')?.textContent).toBe(label);
      expect(Array.from(groups[index].querySelectorAll('a'), link => link.getAttribute('href'))).toEqual(routes);
    }
    expect(nav.querySelectorAll('hr')).toHaveLength(0);
    fixture.componentInstance.toggleNavigation();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(nav.querySelectorAll('hr')).toHaveLength(groups.length - 1);
    expect(groups[0].querySelector('hr')).toBeNull();
    for (const group of groups.slice(1)) {
      expect(group.firstElementChild?.tagName).toBe('HR');
      expect(group.querySelector('p')?.getAttribute('aria-hidden')).toBe('true');
    }
    fixture.componentInstance.toggleNavigation();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(nav.querySelectorAll('hr')).toHaveLength(0);
  });

  it('marks only the current module and preserves the local page name for deep links', async () => {
    const { fixture, router } = await setup();
    const nav = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    for (const [route, destination, label] of [
      ['/inventory', '/inventory', 'Inventario'],
      ['/products/import', '/products', 'Importar catálogo'],
      ['/knowledge', '/knowledge', 'Conocimiento'],
      ['/seller/profile', '/seller', 'Perfil y canales'],
      ['/seller/advanced?agent=sample', '/seller', 'Actividad'],
    ]) {
      await router.navigateByUrl(route);
      fixture.detectChanges();
      await fixture.whenStable();
      const active = nav.querySelector(`a[href="${destination}"]`) as HTMLAnchorElement;
      expect(active.getAttribute('aria-current')).toBe('page');
      expect(nav.querySelectorAll('nav a[aria-current]')).toHaveLength(1);
      expect(fixture.componentInstance.currentLocation().label).toBe(label);
    }
    await router.navigateByUrl('/products');
    fixture.detectChanges();
    await fixture.whenStable();
    const products = nav.querySelector('a[href="/products"]') as HTMLAnchorElement;
    expect(products.getAttribute('aria-current')).toBe('page');
    expect(nav.querySelector('a[href="/inventory"]')?.getAttribute('aria-current')).toBeNull();
  });

  it('groups business settings and subscription, and returns to the previous route', async () => {
    const { fixture, router } = await setup();
    await router.navigateByUrl('/products?view=all');
    await router.navigateByUrl('/settings');
    fixture.detectChanges();
    await fixture.whenStable();
    const contextual = fixture.nativeElement.querySelector('aside[aria-label="Ajustes de sección"]') as HTMLElement;
    expect(contextual.textContent).toContain('General');
    expect(contextual.textContent).toContain('Equipo');
    expect(contextual.querySelector('a[href="/plans"]')?.textContent).toContain('Tu plan');
    expect(contextual.querySelector('a[href="/billing"]')?.textContent).toContain('Facturación');
    const accountMenu = fixture.nativeElement.querySelector('#console-account-menu') as HTMLElement;
    expect(accountMenu.querySelector('a[href="/plans"], a[href="/billing"]')).toBeNull();
    expect(contextual.querySelector('input[type="search"], [role="searchbox"]')).toBeNull();
    fixture.componentInstance.paletteQuery.set('equipo configuracion');
    expect(fixture.componentInstance.filteredPalette()).toContainEqual(expect.objectContaining({ path: '/team' }));
    fixture.componentInstance.paletteQuery.set('datos legales');
    expect(fixture.componentInstance.filteredPalette()).toContainEqual(expect.objectContaining({ path: '/store?seccion=legal' }));
    for (const route of ['/payments', '/channels', '/integrations']) {
      expect(contextual.querySelector(`a[href="${route}"]`)).toBeNull();
    }
    const global = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    expect(global.querySelector('a[href="/orders"]')).not.toBeNull();
    expect(global.querySelector('a[href="/settings/shipping"]')).toBeNull();
    const shipping = contextual.querySelector<HTMLAnchorElement>('a[href="/settings/shipping"]')!;
    shipping.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/settings/shipping');
    expect(shipping.getAttribute('aria-current')).toBe('page');
    expect(fixture.componentInstance.currentLocation()).toEqual({ group: 'Configuración', label: 'Envíos' });
    await router.navigateByUrl('/billing');
    fixture.detectChanges();
    expect(contextual.querySelector('a[href="/billing"]')?.getAttribute('aria-current')).toBe('page');
    contextual.querySelector<HTMLAnchorElement>('[aria-label="Volver desde Configuración"]')!.click();
    await fixture.whenStable();
    expect(router.url).toBe('/products?view=all');
  });
  it('selects store subsections exactly and restores navigation when leaving settings', async () => {
    const { fixture, router } = await setup();
    await router.navigateByUrl('/store?seccion=legal'); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.currentLocation()).toEqual({ group: 'Tienda web', label: 'Datos legales' });
    expect(fixture.componentInstance.railCollapsed()).toBe(false);
    const global = fixture.nativeElement.querySelector('#console-navigation') as HTMLElement;
    expect(global.querySelector('[data-nav-toggle]')).not.toBeNull();
    expect(global.querySelector('a[href="/store?seccion=legal"]')).toBeNull();
    expect(global.querySelector('a[href="/store"]')?.getAttribute('aria-current')).toBeNull();
    expect(isContextLinkActive({ label: 'Temas', path: '/store', icon: 'palette', section: 'temas' }, '/store?seccion=legal')).toBe(false);
    expect(contextForUrl('/store/editor')).toBeUndefined();
    await router.navigateByUrl('/products'); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.railCollapsed()).toBe(false);
    expect(fixture.componentInstance.navCollapsed()).toBe(false);
    expect(fixture.nativeElement.querySelector('aside[aria-label="Ajustes de sección"]')).toBeNull();
    const nav: HTMLElement = fixture.nativeElement.querySelector('#console-navigation');
    const account = nav.querySelector('#console-account-menu');
    const appearance = account?.querySelector<HTMLButtonElement>('ds-appearance button[role="menuitem"]');
    expect(appearance?.textContent).toContain('Apariencia');
    expect(nav.querySelectorAll('ds-appearance')).toHaveLength(1);
    expect(account?.textContent).toContain('Cerrar sesión');
    expect(Array.from(account?.querySelectorAll('[role="menuitem"]') ?? [], item => item.getAttribute('href') ?? item.textContent?.trim()))
      .toEqual(['/profile', '/profile/security', expect.stringContaining('Apariencia'), '/help', 'Cerrar sesión']);
    expect(fixture.nativeElement.querySelector('#console-navigation > button[role="menuitem"]')).toBeNull();
  });
  it('matches accents and variant SKUs, scopes results, wraps keyboard selection and opens the real catalog', async () => {
    const { fixture, router } = await setup();
    const shell = fixture.componentInstance;
    shell.paletteProducts.set([{ id: 'sample', name: 'Café orgánico', sku: 'CF-1', brand: 'Origen', variants: [{ sku: 'CAFE-A' }] } as any]);
    shell.onPaletteQuery('cafe origen');
    expect(shell.searchResults()[0].label).toBe('Café orgánico');
    shell.onPaletteQuery('CAFE-A'); expect(shell.searchResults()[0].id).toBe('product-sample');
    shell.setSearchFilter('seller'); expect(shell.searchResults()).toEqual([]);
    shell.setSearchFilter('products');
    shell.onSearchKey(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(shell.paletteIndex()).toBe(shell.searchResults().length - 1);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    shell.runPaletteAction(shell.searchResults()[0]);
    expect(navigate).toHaveBeenCalledWith('/products?q=Caf%C3%A9%20org%C3%A1nico');
    expect(shell.paletteRecent()[0].label).toBe('Café orgánico');
  });

  it('toggles the search filters, scopes order destinations and clears the query', async () => {
    const { fixture } = await setup();
    const shell = fixture.componentInstance;
    shell.openPalette();
    fixture.detectChanges();
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog[aria-labelledby="palette-title"]');
    const filters = dialog.querySelector<HTMLElement>('#console-search-filters')!;
    const toggle = dialog.querySelector<HTMLButtonElement>('[aria-controls="console-search-filters"]')!;
    expect(filters.hidden).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(filters.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    Array.from(filters.querySelectorAll('button')).find(button => button.textContent === 'Pedidos')!.click();
    fixture.detectChanges();
    expect(filters.hidden).toBe(true);
    expect(shell.searchResults().map(action => action.path)).toEqual(['/orders']);
    shell.onPaletteQuery('sin coincidencias');
    fixture.detectChanges();
    expect(shell.searchResults()).toEqual([]);
    dialog.querySelector<HTMLButtonElement>('[aria-label="Limpiar búsqueda"]')!.click();
    fixture.detectChanges();
    expect(shell.paletteQuery()).toBe('');
    expect(shell.paletteFilter()).toBe('orders');
    expect(dialog.querySelector('[role="combobox"]')?.getAttribute('aria-activedescendant')).toBe('search-result-0');
    dialog.querySelector<HTMLButtonElement>('[aria-label="Quitar filtro: Pedidos"]')!.click();
    fixture.detectChanges();
    expect(shell.paletteFilter()).toBe('all');
    expect(dialog.querySelector('[aria-label="Categorías de búsqueda"]')).not.toBeNull();
  });
});
