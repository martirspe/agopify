import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomersApiService, type CustomerSummary } from '../../core/api/customers-api.service';
import { CustomersPage } from './customers.page';

function customer(key: string, name: string): CustomerSummary {
  return {
    key, name, conversationId: null, latestOrderId: null,
    phones: [], emails: [], channels: ['WEB'], lastActivityAt: '2026-12-12T10:00:00Z',
    orderCount: 1, paidOrderCount: 1, totals: [{ currency: 'PEN', totalCents: 1000 }],
  };
}

describe('CustomersPage selection', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('restores column visibility and order from the URL without changing the search', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const list = vi.fn(() => of({ items: [customer('a', 'Cliente de prueba')], page: 1, pageSize: 25, total: 1 }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'customers', component: CustomersPage }]),
        { provide: CustomersApiService, useValue: { list } },
      ],
    });
    const harness = await RouterTestingHarness.create('/customers?q=prueba&columns=orders,activity&hideColumns=channels');
    const host = harness.routeNativeElement!;
    const headers = () => [...host.querySelectorAll('thead th')].map(header => header.textContent?.trim());
    expect(headers()).toEqual(['', 'Cliente', 'Pedidos', 'Última actividad', 'Total pagado']);
    const reset = [...host.querySelectorAll('button')].find(button => button.textContent?.includes('Restablecer vista'));
    reset!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(headers()).toEqual(['', 'Cliente', 'Canales', 'Última actividad', 'Pedidos', 'Total pagado']);
    expect(list).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).url).toBe('/customers?q=prueba');
  });

  it('shows the contextual header, exports only checked customers and clears the selection', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const createUrl = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:customers-test');
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      imports: [CustomersPage],
      providers: [
        provideRouter([]),
        { provide: CustomersApiService, useValue: {
          list: () => of({ items: [customer('a', '=Prueba'), customer('b', 'Otro cliente')], page: 1, pageSize: 25, total: 2 }),
        } },
      ],
    });
    const fixture = TestBed.createComponent(CustomersPage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const rows = () => host.querySelectorAll('tbody tr');
    const header = () => host.querySelector('thead input[type="checkbox"]') as HTMLInputElement;
    rows()[0].querySelector('input')!.click();
    fixture.detectChanges();
    expect(header().indeterminate).toBe(true);
    expect(host.querySelector('thead [role="status"]')?.textContent).toContain('1 seleccionado');

    (host.querySelector('thead input[role="switch"]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(1);
    expect(header().checked).toBe(true);
    const actions = () => Array.from(host.querySelectorAll('thead ds-button button'));
    (actions().find(button => button.textContent?.includes('Exportar selección')) as HTMLButtonElement).click();
    const blob = createUrl.mock.calls[0][0];
    const csv = await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result)));
      reader.readAsText(blob);
    });
    expect(csv).toContain("'=Prueba");
    expect(csv).not.toContain('Otro cliente');
    (actions().find(button => button.textContent?.includes('Quitar selección')) as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(2);
    expect(header().checked).toBe(false);
  });

  it('validates the manual customer form and opens the new profile after saving', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const create = vi.fn(() => of(customer('manual-new', 'Cliente de prueba')));
    TestBed.configureTestingModule({
      imports: [CustomersPage],
      providers: [
        provideRouter([]),
        { provide: CustomersApiService, useValue: {
          list: () => of({ items: [], page: 1, pageSize: 25, total: 0 }),
          create,
        } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CustomersPage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const headerButton = Array.from(host.querySelectorAll('ds-page-header button'))
      .find(button => button.textContent?.includes('Agregar cliente')) as HTMLButtonElement;
    headerButton.click();
    fixture.detectChanges();
    const dialog = host.querySelector('dialog')!;
    const submit = () => dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    submit();
    fixture.detectChanges();
    expect(create).not.toHaveBeenCalled();
    expect(dialog.querySelector('#customer-name-error')).not.toBeNull();

    const name = dialog.querySelector<HTMLInputElement>('[formControlName="name"]')!;
    name.value = 'Cliente de prueba';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    submit();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledWith({ name: 'Cliente de prueba', phone: undefined, email: undefined });
    expect(navigate).toHaveBeenCalledWith(['/customers', 'manual-new']);
    expect(host.querySelector('dialog')).toBeNull();
  });
});
