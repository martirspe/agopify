import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { MarketingApiService } from '../../core/api/marketing-api.service';
import { MarketingAudiencesComponent } from './marketing-audiences.component';
import { proposeAudience } from './ago-audience-proposal';

afterEach(() => vi.unstubAllGlobals());

it('converts strict thresholds, exclusions and disjunctions without dropping unknown clauses', () => {
  expect(proposeAudience('Clientes que compraron hace más de 60 días o excluir gasto de prueba')).toHaveProperty('error');
  expect(proposeAudience('Compraron hace más de 60 días o excluir gastaron menos de S/ 15,50')).toMatchObject({
    rules: { any: [
      { field: 'daysSincePurchase', op: 'gte', value: 61 },
      { not: { field: 'spend', op: 'lte', value: 1549, currency: 'PEN' } },
    ] },
  });
  expect(proposeAudience('Nombre contiene "Ana y Luis" y por WhatsApp')).toMatchObject({
    rules: { all: [{ field: 'name', value: 'Ana y Luis' }, { field: 'channel', value: 'WHATSAPP' }] },
  });
  expect(proposeAudience('Por WhatsApp y sin pagos pendientes o por Instagram')).toHaveProperty('error');
});

it('previews CRM counts, saves a segment and requests a local snapshot', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const audience = { id: 'fixture', name: 'Compradores', revision: 1, rules: { field: 'paidOrders', op: 'gte', value: 1 } };
  const api = {
    previewAudience: vi.fn(async () => ({ contacts: 5, eligibleRecipients: 2, customerKeys: [] })),
    saveAudience: vi.fn(async () => audience),
    audienceCustomers: vi.fn(async () => ({ items: [{ key: 'manual-1', name: 'Ana' }], total: 1, page: 1, pageSize: 25 })),
    updateAudience: vi.fn(async () => ({ ...audience, revision: 2 })),
    snapshotAudience: vi.fn(async () => ({ id: 'snapshot', customerKeys: ['one'], eligibleRecipientKeys: ['hash'] })),
  };
  TestBed.configureTestingModule({ providers: [{ provide: MarketingApiService, useValue: api }] });
  const fixture = TestBed.createComponent(MarketingAudiencesComponent);
  const host: HTMLElement = fixture.nativeElement;
  const render = async () => { await fixture.whenStable(); fixture.detectChanges(); };
  const click = (label: string) => [...host.querySelectorAll('button')].find(button => button.textContent?.trim() === label)!.click();
  fixture.detectChanges();
  await render();
  click('Vista previa');
  await render();
  expect(api.previewAudience).toHaveBeenCalledWith({ all: [{ field: 'paidOrders', op: 'gte', value: 1 }] });
  expect(host.textContent).toContain('5 contactos');
  const name = host.querySelector<HTMLInputElement>('input[maxlength="120"]')!;
  name.value = 'Compradores';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  click('Guardar audiencia');
  await render();
  expect(api.saveAudience).toHaveBeenCalledWith('Compradores', { all: [{ field: 'paidOrders', op: 'gte', value: 1 }] });
  click('Guardar instantánea');
  await render();
  expect(api.snapshotAudience).toHaveBeenCalledWith(audience);
  expect(host.textContent).toContain('Instantánea guardada');
  click('Editar audiencia');
  await render();
  expect(name.value).toBe('Compradores');
  click('Añadir grupo');
  await render();
  const selects = [...host.querySelectorAll('select')];
  const modes = selects.filter(select => [...select.options].some(option => option.value === 'any'));
  const nested = modes[1];
  nested.value = 'any';
  nested.dispatchEvent(new Event('change', { bubbles: true }));
  const exclusions = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  exclusions[2].checked = true;
  exclusions[2].dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  click('Vista previa');
  await render();
  const rules = { all: [
    { field: 'paidOrders', op: 'gte', value: 1 },
    { not: { any: [{ field: 'paidOrders', op: 'gte', value: 1 }] } },
  ] };
  expect(api.previewAudience).toHaveBeenLastCalledWith(rules);
  click('Guardar audiencia');
  await render();
  expect(api.updateAudience).toHaveBeenCalledWith(audience, 'Compradores', rules);
  expect(host.textContent).toContain('Revisión 2');
  const kind = [...host.querySelectorAll('select')].find(select => [...select.options].some(option => option.value === 'static'))!;
  kind.value = 'static';
  kind.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  click('Buscar clientes');
  await render();
  expect(api.audienceCustomers).toHaveBeenCalledWith('', 1);
  const member = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  member.click();
  await render();
  click('Vista previa');
  await render();
  expect(api.previewAudience).toHaveBeenLastCalledWith({ members: ['manual-1'] });
  click('Nueva audiencia');
  await render();
  const brief = host.querySelector<HTMLTextAreaElement>('textarea')!;
  brief.value = 'Clientes con al menos 2 compras y sin pagos pendientes';
  brief.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  click('Interpretar descripción');
  await render();
  expect(host.textContent).toContain('Compras pagadas ≥ 2');
  const previewCalls = api.previewAudience.mock.calls.length;
  click('Cargar reglas en el editor');
  await render();
  expect(api.previewAudience).toHaveBeenCalledTimes(previewCalls);
  expect(api.saveAudience).toHaveBeenCalledTimes(1);
  click('Vista previa');
  await render();
  expect(api.previewAudience).toHaveBeenLastCalledWith({ all: [
    { field: 'paidOrders', op: 'gte', value: 2 },
    { field: 'pendingPayment', value: false },
  ] });
});
