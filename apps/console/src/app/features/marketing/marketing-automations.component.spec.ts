import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { MarketingApiService, type AutomationContent, type AutomationDraft } from '../../core/api/marketing-api.service';
import { MarketingAutomationsComponent } from './marketing-automations.component';
import { StoreApiService } from '../../core/api/store-api.service';

afterEach(() => vi.unstubAllGlobals());

it('creates a draft, publishes its saved revision and shows the synthetic execution', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const draft: AutomationDraft = {
    id: 'draft', name: 'Pedido de prueba', type: 'ORDER_CREATED',
    actions: [{ type: 'WAIT', minutes: 1 }], draftRevision: 1, publishedVersion: null,
  };
  const eventId = '98e2800d-fa18-4f48-86a9-c90ea91b9df7';
  const api = {
    automationDrafts: vi.fn(async () => ({ items: [], nextCursor: null })),
    automationRecipes: vi.fn(async () => ({ items: [] })),
    saveAutomation: vi.fn(async (_content: AutomationContent) => draft),
    publishAutomation: vi.fn(async () => ({ ...draft, publishedVersion: 1 })),
    issueReference: vi.fn(async () => ({ token: 'A'.repeat(32), expiresAt: '2027-01-03T12:00:00Z', revision: 1 })),
    attribution: vi.fn(async () => ({
      model: 'DIRECT',
      items: [{ revision: 1, currency: 'PEN', orders: 2, conversions: 1, grossCents: 11000, refundedCents: 11000, netCents: 0 }],
    })),
    automationVersion: vi.fn(async () => ({ ...draft, version: 1, publishedAt: '2026-12-27T12:00:00Z' })),
    automationSimulationMetrics: vi.fn(async () => ({
      evaluated: 3, matched: 2, completed: 2, waiting: 0, cancelled: 0, expired: 0,
      goalEvaluated: 2, goalReached: 1, goalRate: 0.5,
    })),
    simulateAutomation: vi.fn(async () => ({
      event: { eventId }, dispatch: { decision: 'DENY' },
      evaluations: [{
        trigger: { id: draft.id, name: draft.name }, version: 1, passed: true,
        checks: [], executionStatus: 'WAITING', resumeAt: '2026-12-27T12:01:00Z',
        actionResults: [{ position: 1, type: 'WAIT', status: 'SIMULATED' }],
      }],
    })),
  };
  TestBed.configureTestingModule({ providers: [
    { provide: MarketingApiService, useValue: api },
    { provide: StoreApiService, useValue: { get: async () => ({ url: 'https://store.example.test/', availability: { public: true } }) } },
  ] });
  const fixture = TestBed.createComponent(MarketingAutomationsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const render = async () => {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('fieldset')?.disabled).toBe(false);
    });
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
    expect(button).toBeDefined();
    button!.click();
    await render();
  };
  fixture.detectChanges();
  await render();
  const name = [...host.querySelectorAll('label')].find(label => label.textContent?.includes('Nombre del flujo'))!.querySelector('input')!;
  name.value = draft.name;
  name.dispatchEvent(new Event('input'));
  await click('Añadir paso');
  expect(host.textContent).toContain('Paso 1');
  await click('Guardar borrador');
  expect(api.saveAutomation).toHaveBeenCalledWith({ name: draft.name, type: 'ORDER_CREATED', actions: draft.actions }, undefined);
  expect(api.publishAutomation).not.toHaveBeenCalled();
  await click('Publicar para simulación');
  expect(api.publishAutomation).toHaveBeenCalledWith(draft);
  const variant = host.querySelector<HTMLSelectElement>('select:has(option[value="A"])')!;
  variant.value = 'B';
  variant.dispatchEvent(new Event('change'));
  await click('Generar enlace de 7 días');
  expect(api.issueReference).toHaveBeenCalledWith('automation', draft.id, 1, 'B');
  expect(host.querySelector<HTMLInputElement>('input[readonly]')?.value)
    .toBe('https://store.example.test/?marketingRef=' + 'A'.repeat(32));
  await click('Consultar pedidos atribuidos');
  expect(api.attribution).toHaveBeenCalledWith('automation', draft.id, 'DIRECT', 7);
  expect(host.textContent).toContain('Pedidos 2 · Conversiones pagadas 1');
  expect(host.textContent).toContain('Ingresos netos');
  const model = [...host.querySelectorAll('select')].find(select =>
    [...select.options].some(option => option.value === 'FIRST_TOUCH'),
  )!;
  model.value = 'FIRST_TOUCH';
  model.dispatchEvent(new Event('change'));
  await render();
  const window = [...host.querySelectorAll('select')].find(select => select.options.length === 7 && select.options[0].value === '1')!;
  window.value = '3';
  window.dispatchEvent(new Event('change'));
  await click('Consultar pedidos atribuidos');
  expect(api.attribution).toHaveBeenCalledWith('automation', draft.id, 'FIRST_TOUCH', 3);
  await click('Simular evento');
  expect(api.automationVersion).toHaveBeenCalledWith(draft.id, 1);
  expect(api.simulateAutomation).toHaveBeenCalledWith(expect.objectContaining({
    type: 'ORDER_CREATED', subjectKey: 'synthetic:console-test', facts: {},
  }));
  expect(host.textContent).toContain('Envíos bloqueados');
  expect(host.textContent).toContain('En espera');
  await click('Consultar versión');
  expect(api.automationSimulationMetrics).toHaveBeenCalledWith(draft.id, 1);
  expect(host.textContent).toContain('3 eventos evaluados · 2 coincidencias');
  expect(host.textContent).toContain('50%');
});

it('configures and saves distinct destinations and an objective from the editor', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  const draft: AutomationDraft = {
    id: 'draft', name: 'Calificación', type: 'ORDER_CREATED', draftRevision: 1, publishedVersion: null,
    actions: [{ type: 'WAIT', minutes: 1 }, { type: 'WAIT', minutes: 1 }, { type: 'END' }],
  };
  const saveAutomation = vi.fn(async () => draft);
  TestBed.configureTestingModule({ providers: [{
    provide: MarketingApiService,
    useValue: {
      automationDrafts: async () => ({ items: [draft], nextCursor: null }),
      automationRecipes: async () => ({ items: [] }),
      saveAutomation,
    },
  }] });
  const fixture = TestBed.createComponent(MarketingAutomationsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const render = async () => {
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('fieldset')?.disabled).toBe(false);
    });
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const select = async (label: string, option: string, index = 0) => {
    const control = [...host.querySelectorAll('label')].filter(item => item.textContent?.trim().startsWith(label))[index].querySelector('select')!;
    const choice = [...control.options].find(item => item.textContent?.trim().startsWith(option));
    expect(choice).toBeDefined();
    control.value = choice!.value;
    control.dispatchEvent(new Event('change'));
    await render();
  };
  fixture.detectChanges();
  await render();
  await select('Abrir automatización', 'Calificación');
  await select('Tipo de paso', 'Ramificar por condición');
  await select('Tipo de paso', 'Comprobar objetivo', 1);
  await select('Si falla', 'Paso 3');
  const name = [...host.querySelectorAll('label')].find(item => item.textContent?.includes('Nombre del objetivo'))!.querySelector('input')!;
  name.value = 'Pedido pagado';
  name.dispatchEvent(new Event('input'));
  [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === 'Guardar borrador')!.click();
  await render();
  expect(saveAutomation).toHaveBeenCalledWith({
    name: draft.name, type: draft.type, actions: [
      { type: 'BRANCH', onTrue: 2, onFalse: 3, conditions: { mode: 'ALL', rules: [{ field: 'hasConsent', operator: 'EQ', value: true }] } },
      { type: 'GOAL', goalName: 'Pedido pagado', conditions: { mode: 'ALL', rules: [{ field: 'orderStatus', operator: 'EQ', value: 'PAID' }] } },
      { type: 'END' },
    ],
  }, draft);
});
