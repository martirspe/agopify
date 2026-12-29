import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { MarketingApiService, type MarketingOverview, type WhatsAppTemplateCatalog } from '../../core/api/marketing-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { MarketingPage } from './marketing.page';
import { comparePeriods, qualityInsights, segmentInsights } from './ago-campaign-insights';

it('limits insights to comparable currencies, known segments and low-quality marketing templates', () => {
  const row = { revision: 1, currency: 'PEN', orders: 10, conversions: 6, grossCents: 1200, refundedCents: 0, netCents: 1200 };
  const period = { since: '2026-11-30', until: '2026-12-30' };
  const current = [row, { ...row, currency: 'USD' }, { ...row, currency: 'EUR', orders: 9 }];
  const previous = [row, { ...row, currency: 'EUR' }];
  expect(comparePeriods({ ...period, previousSince: '2026-10-31', current, previous }))
    .toEqual([{ current: row, previous: row }]);
  expect(segmentInsights({
    ...period, simulations: { completed: 0, blocked: 0, matches: 0 }, totals: [row],
    items: [{ ...row, dimensionKey: 's1', name: 'Recurrentes' }, { ...row, dimensionKey: null }, { ...row, dimensionKey: 's2', orders: 9 }],
  })).toEqual(['Segmento Recurrentes · 6 de 10 pedidos pagados en PEN. Revisa los pedidos pendientes de este segmento.']);
  const template = { id: 'one', name: 'oferta', language: 'es', status: 'APPROVED', category: 'MARKETING', quality_score: { score: 'RED' } };
  expect(qualityInsights({ syncedAt: period.until, templates: [template, { ...template, id: 'two', category: 'UTILITY' }] }))
    .toContain('calidad baja · 1');
});

describe('MarketingPage', () => {
  it('loads the real channel count from the API after retrying an error', async () => {
    const overview = vi.fn<() => Promise<MarketingOverview>>()
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({
        enabled: true,
        whatsapp: { connectedSenders: 2 },
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
      });
    const controls = vi.fn()
      .mockResolvedValueOnce({ tenantPaused: true, senderPaused: true, dispatch: { decision: 'DENY', blockers: ['TENANT_PAUSED'] } })
      .mockResolvedValueOnce({ tenantPaused: false, senderPaused: false, dispatch: { decision: 'DENY', blockers: ['DISPATCH_DISABLED'] } });
    const followUp = vi.fn(async () => ({
      blocked: false, carts: 1,
      items: [{ kind: 'LEAD', conversationId: 'lead', score: 85 },
        { kind: 'POST_SALE', conversationId: 'buyer', orderId: 'order', code: '1001' }],
      product: { orderId: 'order', name: 'Bolso', priceCents: 2500, currency: 'PEN', priceVaries: false },
    }));
    const setPaused = vi.fn().mockResolvedValue(undefined);
    const comparison = vi.fn(async () => ({
      previousSince: '2026-10-31T00:00:00Z', since: '2026-11-30T00:00:00Z', until: '2026-12-30T00:00:00Z',
      current: [{ currency: 'PEN', orders: 12, conversions: 10, grossCents: 21000, refundedCents: 1000, netCents: 20000 }],
      previous: [{ currency: 'PEN', orders: 10, conversions: 5, grossCents: 10000, refundedCents: 0, netCents: 10000 }],
    }));
    const dashboard = vi.fn(async () => ({
      since: '2026-12-01T00:00:00Z', until: '2026-12-30T12:00:00Z',
      simulations: { completed: 2, blocked: 1, matches: 3 },
      totals: [{ currency: 'PEN', orders: 2, conversions: 1, grossCents: 11000, refundedCents: 11000, netCents: 0 }],
      items: [],
    }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MarketingApiService, useValue: { overview, dashboard, comparison, controls, setPaused, followUp, templateCatalog: async () => ({ templates: [], syncedAt: null }) } },
        { provide: MessagingApiService, useValue: { listChannels: async () => [
          { id: 'wa', type: 'WHATSAPP', displayName: 'WhatsApp de prueba' },
          { id: 'ig', type: 'INSTAGRAM', displayName: 'Instagram de prueba' },
        ] } },
      ],
    });
    const fixture = TestBed.createComponent(MarketingPage);
    const host: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    expect(host.querySelector('[role="status"][aria-busy="true"]')?.getAttribute('aria-label')).toBe('Cargando Marketing');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.textContent).toContain('No pudimos cargar Marketing');
    host.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('dl')?.textContent).toMatch(/Números conectados\s*2/);
    expect(host.querySelector('dl')?.textContent).toContain('Desactivados');
    expect(overview).toHaveBeenCalledTimes(2);
    const panel = host.querySelector('app-marketing-dashboard')!;
    panel.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dashboard).toHaveBeenCalledWith('DIRECT', 7, 30, 'origin');
    expect(panel.textContent).toContain('50% de pedidos pagados');
    expect(panel.textContent).toContain('Coincidencias de automatización 3');
    expect(panel.textContent).toContain('Pedidos atribuidos sin conversión pagada · 1 de 2');
    expect(panel.textContent).toContain('Hay ajustes por reembolsos o contracargos en PEN');
    expect(panel.textContent).toContain('Simulaciones de campaña bloqueadas · 1');
    [...panel.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Comparar periodos completos')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(comparison).toHaveBeenCalledWith('DIRECT', 7, 30);
    expect(panel.textContent).toContain('Variación de ingresos netos');
    const dimension = panel.querySelector<HTMLSelectElement>('select:has(option[value="day"])')!;
    dimension.value = 'day';
    dimension.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.textContent).not.toContain('Total PEN');
    expect(panel.textContent).not.toContain('Recomendaciones de Ago');
    expect(panel.textContent).not.toContain('Variación de ingresos netos');
    panel.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dashboard).toHaveBeenCalledWith('DIRECT', 7, 30, 'day');
    [...host.querySelectorAll('button')].find(button => button.textContent?.includes('Cargar emisores'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const selector = host.querySelector<HTMLSelectElement>('#marketing-sender')!;
    expect([...selector.options].map(option => option.value)).toEqual(['', 'wa']);
    selector.value = 'wa';
    selector.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    [...host.querySelectorAll('button')].find(button => button.textContent?.includes('Levantar pausa del comercio'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(setPaused).toHaveBeenCalledWith(false, undefined);
    expect(controls).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Los envíos siguen desactivados.');
    const review = host.querySelector('app-ago-follow-up')!;
    expect(followUp).not.toHaveBeenCalled();
    review.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(followUp).toHaveBeenCalledWith('wa');
    expect(review.textContent).toContain('85/100');
    expect(review.textContent).toContain('Bolso');
    expect(review.textContent).toContain('Carritos aún abandonados');
    expect(review.querySelector('a[href*="conversation=lead"]')).toBeTruthy();
    expect(review.querySelector('a[href*="/orders/order"]')).toBeTruthy();
    selector.value = '';
    selector.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('app-ago-follow-up')).toBeNull();
  });

  it('retains the saved catalog on sync failure and replaces it on retry', async () => {
    const templateCatalog = vi.fn<() => Promise<WhatsAppTemplateCatalog>>()
      .mockRejectedValueOnce(new Error('read failed'))
      .mockResolvedValue({ templates: [], syncedAt: null });
    const syncTemplateCatalog = vi.fn<() => Promise<WhatsAppTemplateCatalog>>()
      .mockResolvedValueOnce({
        syncedAt: '2026-12-13T15:00:00.000Z',
        templates: [{ id: '1', name: 'oferta', language: 'es_PE', category: 'MARKETING', status: 'PAUSED', quality_score: { score: 'YELLOW' } }],
      })
      .mockRejectedValueOnce(new Error('sync failed'))
      .mockResolvedValueOnce({ templates: [], syncedAt: '2026-12-13T15:01:00.000Z' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: MarketingApiService,
          useValue: {
            overview: async () => ({ enabled: true, whatsapp: { connectedSenders: 1 } }),
            controls: async () => ({ tenantPaused: true, senderPaused: true, dispatch: { blockers: [] } }),
            templateCatalog, syncTemplateCatalog,
            messageMetrics: async () => ({
              since: '2026-11-27T00:00:00Z', until: '2026-12-27T00:00:00Z',
              accepted: 5, sent: 3, delivered: 2, read: 1, failed: 1, withoutReceipt: 1,
              replies: 3, replied: 2, repliedDelivered: 1, deliveryRate: 0.4, readRate: 0.5, responseRate: 0.5,
              buttonReplies: 2, buttonMessages: 1, buttonDelivered: 1, buttonRate: 0.5,
            }),
          },
        },
        { provide: MessagingApiService, useValue: { listChannels: async () => [{ id: 'wa', type: 'WHATSAPP' }] } },
      ],
    });
    const fixture = TestBed.createComponent(MarketingPage);
    const host: HTMLElement = fixture.nativeElement;
    const render = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const click = (label: string) =>
      [...host.querySelectorAll('button')].find(button => button.textContent?.trim() === label)!.click();
    fixture.detectChanges();
    await render();
    click('Cargar emisores');
    await render();
    const sender = host.querySelector<HTMLSelectElement>('#marketing-sender')!;
    sender.value = 'wa';
    sender.dispatchEvent(new Event('change'));
    await render();
    expect(templateCatalog).toHaveBeenCalledWith('wa');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('No pudimos cargar las plantillas');
    click('Reintentar consulta');
    await render();
    expect(host.textContent).toContain('Sincroniza para consultar las plantillas');
    expect(syncTemplateCatalog).not.toHaveBeenCalled();
    click('Consultar métricas');
    await render();
    expect(host.textContent).toContain('Entregados 2 de 5 aceptados · 40%');
    expect(host.textContent).toContain('Respuestas 3 · Mensajes con respuesta 2');
    expect(host.textContent).toContain('Respuestas de botón 2 · Mensajes con interacción 1');
    expect(host.textContent).toContain('Mensajes aceptados sin acuse · 1 de 5');
    expect(host.textContent).not.toContain('hay cero respuestas vinculadas');
    expect(host.textContent).toContain('Con respuesta 1 de 2 entregados');
    expect(host.textContent).toContain('50%');

    click('Sincronizar plantillas');
    fixture.detectChanges();
    expect(host.textContent).toContain('Sincronizando plantillas');
    expect(sender.disabled).toBe(true);
    await render();
    expect(syncTemplateCatalog).toHaveBeenCalledWith('wa');
    expect(host.querySelector('time')?.dateTime).toBe('2026-12-13T15:00:00.000Z');
    expect(host.textContent).toContain('oferta');
    expect(host.textContent).toContain('En pausa');
    expect(host.textContent).toContain('Calidad Media');

    click('Sincronizar plantillas');
    await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('No pudimos sincronizar');
    expect(host.textContent).toContain('oferta');
    click('Sincronizar plantillas');
    await render();
    expect(host.textContent).toContain('Esta cuenta de WhatsApp no tiene plantillas');
    expect(host.textContent).not.toContain('oferta');
  });

  it('filters and sorts the saved catalog with URL state and restarts the visible list', async () => {
    const templates = Array.from({ length: 23 }, (_, index) => ({
      id: String(index),
      name: `promoción_${index}`,
      language: 'es_PE',
      status: index % 2 ? 'PAUSED' : 'APPROVED',
      category: index === 21 ? 'UTILITY' : 'MARKETING',
    }));
    const templateCatalog = vi.fn().mockResolvedValue({
      templates, syncedAt: '2026-12-13T15:00:00.000Z',
    });
    const syncTemplateCatalog = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: MarketingPage }]),
        { provide: MarketingApiService, useValue: {
          overview: async () => ({ enabled: true, whatsapp: { connectedSenders: 1 } }),
          controls: async () => ({ tenantPaused: true, senderPaused: true, dispatch: { blockers: [] } }),
          templateCatalog, syncTemplateCatalog,
        } },
        { provide: MessagingApiService, useValue: { listChannels: async () => [{ id: 'wa', type: 'WHATSAPP' }] } },
      ],
    });
    const fixture = TestBed.createComponent(MarketingPage);
    const host: HTMLElement = fixture.nativeElement;
    const router = TestBed.inject(Router);
    const render = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const button = (label: string) =>
      [...host.querySelectorAll('button')].find(element => element.textContent?.trim() === label)!;
    const select = (label: string) =>
      [...host.querySelectorAll('select')].find(element => element.labels?.[0]?.textContent?.trim().startsWith(label))!;
    const choose = async (element: HTMLSelectElement, value: string) => {
      element.value = value;
      element.dispatchEvent(new Event('change'));
      await render();
    };
    const names = () => [...host.querySelectorAll('.tw\\:font-semibold')].filter(element =>
      element.textContent?.includes('promoción_'),
    ).map(element => element.textContent?.trim());

    fixture.detectChanges();
    await render();
    button('Cargar emisores').click();
    await render();
    await choose(host.querySelector<HTMLSelectElement>('#marketing-sender')!, 'wa');
    expect(names()).toHaveLength(20);
    button('Ver más plantillas').click();
    await render();
    expect(names()).toHaveLength(23);

    await choose(select('Ordenar por nombre'), 'desc');
    expect(names()).toHaveLength(20);
    expect(names()[0]).toBe('promoción_22');
    await choose(select('Estado'), 'PAUSED');
    await choose(select('Categoría'), 'UTILITY');
    expect(names()).toEqual(['promoción_21']);

    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'PROMOCION 21';
    search.dispatchEvent(new Event('input'));
    await render();
    expect(names()).toEqual(['promoción_21']);
    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      templateOrder: 'desc', templateStatus: 'PAUSED', templateCategory: 'UTILITY', templateQuery: 'PROMOCION 21',
    });
    await router.navigateByUrl('/?templateStatus=REJECTED&templateOrder=desc');
    await render();
    expect(select('Estado').value).toBe('REJECTED');
    expect(names()).toEqual([]);
    expect(host.textContent).toContain('Ninguna plantilla coincide');
    button('Limpiar filtros').click();
    await render();
    expect(router.parseUrl(router.url).queryParams).toEqual({ templateOrder: 'desc' });
    expect(names()[0]).toBe('promoción_22');
    expect(templateCatalog).toHaveBeenCalledTimes(1);
    expect(syncTemplateCatalog).not.toHaveBeenCalled();
  });
});
