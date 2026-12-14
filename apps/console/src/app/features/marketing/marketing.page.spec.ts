import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { MarketingApiService, type MarketingOverview, type WhatsAppTemplateCatalog } from '../../core/api/marketing-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { MarketingPage } from './marketing.page';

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
      .mockResolvedValueOnce({ tenantPaused: false, senderPaused: true, dispatch: { decision: 'DENY', blockers: ['DISPATCH_DISABLED'] } });
    const setPaused = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MarketingApiService, useValue: { overview, controls, setPaused, templateCatalog: async () => ({ templates: [], syncedAt: null }) } },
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
    [...host.querySelectorAll('button')].find(button => button.textContent?.includes('Cargar emisores'))!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const selector = host.querySelector('select')!;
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
    const sender = host.querySelector('select')!;
    sender.value = 'wa';
    sender.dispatchEvent(new Event('change'));
    await render();
    expect(templateCatalog).toHaveBeenCalledWith('wa');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('No pudimos cargar las plantillas');
    click('Reintentar consulta');
    await render();
    expect(host.textContent).toContain('Sincroniza para consultar las plantillas');
    expect(syncTemplateCatalog).not.toHaveBeenCalled();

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
    await choose(host.querySelector('select')!, 'wa');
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
