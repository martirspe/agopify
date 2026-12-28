import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { DsConfirmService } from '@agopify/ui';
import { MarketingApiService } from '../../core/api/marketing-api.service';
import { MarketingTemplateDraftsComponent } from './marketing-template-drafts.component';
import { proposeCopy } from './ago-copywriter';

it('keeps the existing customer binding when the model already greets by name', () => {
  const result = proposeCopy('reactivacion_clientes', '', true);
  expect(result?.tone).toContain('Cercano');
  for (const variant of result?.variants ?? []) {
    expect(variant.variableBindings?.filter(({ source }) => source === 'CUSTOMER_NAME'))
      .toEqual([{ variable: 'cliente', source: 'CUSTOMER_NAME' }]);
    expect(variant.body.match(/\{\{cliente\}\}/g)).toHaveLength(1);
  }
  expect(result?.variants).toHaveLength(2);
});

it('previews a commercial model and saves an editable copy only after explicit submit', async () => {
  const saveTemplateDraft = vi.fn(async content => ({ ...content, id: 'draft-1', revision: 1 }));
  TestBed.configureTestingModule({
    providers: [
      { provide: MarketingApiService, useValue: { templateDrafts: async () => [], saveTemplateDraft } },
      { provide: DsConfirmService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(MarketingTemplateDraftsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const button = (label: string) => [...host.querySelectorAll('button')]
    .find(item => item.textContent?.trim() === label);
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  fixture.detectChanges();
  button('Ver borradores')!.click();
  await render();
  button('Explorar biblioteca')!.click();
  await render();
  expect(host.textContent).toContain('Recibimos tu pedido PED-1042');
  const select = host.querySelector('select')!;
  expect(select.options).toHaveLength(16);
  select.value = 'codigo_verificacion';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  button('Usar modelo')!.click();
  await render();
  expect(host.textContent).toContain('123456');
  expect(host.querySelector('textarea')).toBeNull();
  const expiration = host.querySelector<HTMLInputElement>('[formControlName="otpExpirationMinutes"]')!;
  expiration.value = '91';
  expiration.dispatchEvent(new Event('input', { bubbles: true }));
  button('Guardar borrador')!.click();
  await render();
  expect(saveTemplateDraft).not.toHaveBeenCalled();
  expiration.value = '5';
  expiration.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  expect(host.textContent).toContain('Caduca en 5 minutos');
  button('Guardar borrador')!.click();
  await render();
  expect(saveTemplateDraft).toHaveBeenCalledWith(expect.objectContaining({
    requestedCategory: 'AUTHENTICATION', body: '', otpButtonText: 'Copiar código',
    otpExpirationMinutes: 5, buttons: [], variableExamples: [], variableBindings: [],
  }), undefined);
  expect(JSON.stringify(saveTemplateDraft.mock.calls)).not.toContain('123456');
  saveTemplateDraft.mockClear();
  button('Explorar biblioteca')!.click();
  await render();
  const librarySelect = host.querySelector('select')!;

  librarySelect.value = 'recuperacion_carrito';
  librarySelect.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  expect(host.textContent).toContain('Dejaste 2 unidades en tu carrito de Casa Lima');
  expect(host.textContent).toContain('Requiere consentimiento promocional vigente');
  button('Usar modelo')!.click();
  await render();
  expect(saveTemplateDraft).not.toHaveBeenCalled();
  const name = host.querySelector<HTMLInputElement>('[formControlName="name"]')!;
  expect(name.value).toBe('recuperacion_carrito');
  name.value = 'carrito_personalizado';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  button('Guardar borrador')!.click();
  await render();
  expect(saveTemplateDraft).toHaveBeenCalledWith(expect.objectContaining({
    name: 'carrito_personalizado',
    requestedCategory: 'MARKETING',
    variableExamples: [{ variable: 'unidades', value: '2' }, { variable: 'comercio', value: 'Casa Lima' }],
    variableBindings: [{ variable: 'unidades', source: 'CART_QUANTITY' }, { variable: 'comercio', source: 'STORE_NAME' }],
  }), undefined);
  saveTemplateDraft.mockClear();
  button('Abrir Ago Copywriter')!.click();
  await render();
  const detail = host.querySelector<HTMLTextAreaElement>('textarea')!;
  detail.value = 'Consulta los plazos de entrega por aquí.';
  detail.dispatchEvent(new Event('input', { bubbles: true }));
  host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  button('Preparar variantes')!.click();
  await render();
  expect(host.textContent).toContain('Tono recomendado');
  expect(host.textContent).toContain('Servicial');
  expect(host.textContent).toContain('Personalización sugerida');
  expect(host.textContent).toContain('Hola, Ana.');
  expect(host.textContent).toContain('Dejaste 2 unidades');
  expect(host.textContent).toContain('¿Quieres continuar tu compra?');
  expect(host.textContent).toContain('Consulta los plazos de entrega por aquí.');
  const cta = host.querySelector<HTMLSelectElement>('select:has(option[value="Retomar mi compra"])')!;
  cta.value = 'Retomar mi compra';
  cta.dispatchEvent(new Event('change', { bubbles: true }));
  button('Cargar variante B')!.click();
  await render();
  expect(saveTemplateDraft).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('[formControlName="name"]')?.value).toBe('ago_recuperacion_carrito_b');
  expect(host.querySelector<HTMLTextAreaElement>('[formControlName="body"]')?.value)
    .toContain('Hay {{unidades}} unidades en tu carrito de {{comercio}}');
  button('Guardar borrador')!.click();
  await render();
  expect(saveTemplateDraft).toHaveBeenCalledWith(expect.objectContaining({
    name: 'ago_recuperacion_carrito_b',
    buttons: [{ type: 'QUICK_REPLY', text: 'Retomar mi compra' }],
    variableBindings: [{ variable: 'unidades', source: 'CART_QUANTITY' }, { variable: 'comercio', source: 'STORE_NAME' }, { variable: 'cliente', source: 'CUSTOMER_NAME' }],
  }), undefined);
});

it('creates a local draft, preserves a rejected edit and sends the saved revision', async () => {
  const draft = {
    id: 'draft-1', revision: 1, name: 'oferta', language: 'es', requestedCategory: 'MARKETING',
    body: '', updatedAt: '2026-12-13T00:00:00Z',
    variableBindings: [{ variable: '1', source: 'STORE_NAME' }],
  };
  const saveTemplateDraft = vi.fn()
    .mockResolvedValueOnce(draft)
    .mockResolvedValueOnce({ ...draft, id: 'draft-2', name: 'oferta_copia' })
    .mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { message: 'El borrador cambió.' } }));
  const removeTemplateDraft = vi.fn().mockResolvedValue(undefined);
  const validateTemplateDraft = vi.fn()
    .mockResolvedValueOnce({ revision: 2, valid: true, issues: [] })
    .mockResolvedValueOnce({
      revision: 1, valid: false, issues: [
        { severity: 'ERROR', field: 'body', code: 'BODY_REQUIRED' },
      ],
    });
  const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  TestBed.configureTestingModule({
    providers: [
      { provide: MarketingApiService, useValue: { templateDrafts: async () => [], saveTemplateDraft, removeTemplateDraft, validateTemplateDraft } },
      { provide: DsConfirmService, useValue: { confirm } },
    ],
  });
  const fixture = TestBed.createComponent(MarketingTemplateDraftsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = (label: string) => [...host.querySelectorAll('button')]
    .find(button => button.textContent?.trim() === label)!.click();
  const input = (control: string, value: string) => {
    const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[formControlName="${control}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };

  fixture.detectChanges();
  click('Ver borradores');
  await render();
  expect(host.textContent).toContain('Aún no hay borradores');
  click('Nuevo borrador');
  await render();
  click('Guardar borrador');
  expect(saveTemplateDraft).not.toHaveBeenCalled();
  input('name', 'oferta');
  click('Añadir vínculo');
  await render();
  input('variable', '1');
  click('Guardar borrador');
  await render();
  expect(saveTemplateDraft).toHaveBeenLastCalledWith(expect.objectContaining({
    variableBindings: draft.variableBindings,
  }), undefined);
  expect(host.textContent).toContain('Borrador guardado');
  click('Validar');
  await render();
  expect(host.textContent).toContain('Actualiza la lista para validar la revisión más reciente');
  click('Validar');
  await render();
  expect(validateTemplateDraft).toHaveBeenLastCalledWith('draft-1');
  expect(host.textContent).toContain('Escribe el cuerpo de la plantilla');
  expect(host.textContent).toContain('Meta determina la aprobación');
  click('Duplicar');
  await render();
  expect(host.querySelector<HTMLInputElement>('[formControlName="name"]')?.value).toBe('oferta_copia');
  click('Guardar borrador');
  await render();
  expect(saveTemplateDraft).toHaveBeenLastCalledWith(expect.objectContaining({
    name: 'oferta_copia', variableBindings: draft.variableBindings,
  }), undefined);
  click('Eliminar');
  await render();
  expect(removeTemplateDraft).not.toHaveBeenCalled();
  click('Eliminar');
  await render();
  expect(removeTemplateDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'draft-2', revision: 1 }));
  expect(host.textContent).not.toContain('oferta_copia');
  click('Editar');
  await render();
  input('body', 'Texto local');
  input('header', 'Hola {{1}}');
  input('footer', 'Gracias');
  click('Añadir botón');
  click('Añadir ejemplo de variable');
  await render();
  input('text', 'Ver opciones');
  const buttonType = host.querySelector<HTMLSelectElement>('[formControlName="type"]')!;
  buttonType.value = 'URL_DYNAMIC';
  buttonType.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  input('destination', 'https://tienda.example/pedidos/');
  input('exampleSuffix', 'pedido-42');
  await render();
  expect(host.textContent).toContain('https://tienda.example/pedidos/pedido-42');
  input('variable', '1');
  input('value', 'Ana');
  const source = host.querySelector<HTMLSelectElement>('[formControlName="source"]')!;
  source.value = 'PRODUCT_METAFIELD';
  source.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  input('key', 'material');
  input('namespace', 'ficha');
  await render();
  const preview = [...host.querySelectorAll('ds-form-section')]
    .find(section => section.textContent?.includes('Vista previa') && !section.textContent?.includes('Guardar borrador'));
  expect(preview?.textContent).toContain('Hola Ana');
  expect(preview?.textContent).toContain('Ver opciones');
  expect(preview?.textContent).toContain('Texto local');
  expect(preview?.textContent).toContain('Gracias');
  click('Guardar borrador');
  await render();
  expect(saveTemplateDraft).toHaveBeenLastCalledWith(expect.objectContaining({
    body: 'Texto local', header: 'Hola {{1}}', footer: 'Gracias',
    buttons: [{
      type: 'URL_DYNAMIC', text: 'Ver opciones',
      destination: 'https://tienda.example/pedidos/', exampleSuffix: 'pedido-42',
    }],
    variableExamples: [{ variable: '1', value: 'Ana' }],
    variableBindings: [{ variable: '1', source: 'PRODUCT_METAFIELD', key: 'material', namespace: 'ficha' }],
  }), draft);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('El borrador cambió');
  expect(host.querySelector('textarea')?.value).toBe('Texto local');
  const headerFormat = host.querySelector<HTMLSelectElement>('[formControlName="headerFormat"]')!;
  headerFormat.value = 'VIDEO';
  headerFormat.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  expect(host.querySelector('[formControlName="header"]')).toBeNull();
  expect(host.textContent).toContain('Muestra sintética para la revisión simulada');
  click('Guardar borrador');
  await render();
  expect(saveTemplateDraft).toHaveBeenLastCalledWith(expect.objectContaining({
    header: null, mediaHeader: 'VIDEO',
  }), draft);
});
