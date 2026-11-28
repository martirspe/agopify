import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AgentsApiService } from '../../core/api/agents-api.service';
import { KnowledgeApiService } from '../../core/api/knowledge-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { SellerPage } from './seller.page';
import { SellerPlaygroundComponent } from './seller-playground.component';
import { DsConfirmService } from '@agopify/ui';

const session = { id: 'test-session', tenantId: 'test-tenant', title: 'Prueba', createdAt: '', updatedAt: '', messages: [] };

async function setupSeller() {
  const api = { list: vi.fn(async () => []), get: vi.fn(), update: vi.fn() };
  TestBed.configureTestingModule({ imports: [SellerPage], providers: [
    provideRouter([]),
    { provide: AgentsApiService, useValue: api },
    {
      provide: KnowledgeApiService,
      useValue: {
        listFaqs: async () => [],
        listJourneys: async () => [],
        getPolicyCatalog: async () => ({ topics: [], templates: [] }),
      },
    },
    { provide: MessagingApiService, useValue: { listChannels: async () => [] } },
  ] });
  const fixture = TestBed.createComponent(SellerPage);
  await fixture.whenStable();
  const page = fixture.componentInstance;
  page.agents.set([{ id: 'test-agent', name: 'Vendedor', isActive: true, isPrimary: true, promptMode: 'guided', channelIds: [] }]);
  page.agentId.set('test-agent');
  page.form.patchValue({ name: 'Vendedor', isActive: true });
  page.quality.set({ score: 230, max: 230, completedFields: 12, totalFields: 12, missingHints: [] });
  fixture.detectChanges();
  return { fixture, page, api };
}

beforeEach(() => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('seller configuration feedback', () => {
  it('confirms a successful profile save in the shared toast', async () => {
    const { page, fixture, api } = await setupSeller();
    api.update.mockResolvedValue({
      ...page.form.getRawValue(), id: 'test-agent', tenantId: 'test-tenant',
      isPrimary: true, channelIds: [], aiRuntimeMode: 'inherit', quality: page.quality(),
    });

    await page.save();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('ds-toast [role="status"]')?.textContent).toContain('Vendedor actualizado');
    expect(host.querySelector('.tw\\:feedback-success')).toBeNull();
  });

  it('discards configuration changes locally and restores the last loaded seller', async () => {
    const { page, fixture, api } = await setupSeller();
    const saved = {
      ...page.form.getRawValue(), id: 'test-agent', tenantId: 'test-tenant',
      isPrimary: true, channelIds: [], aiRuntimeMode: 'inherit', quality: page.quality(),
    };
    api.get.mockResolvedValue(saved);
    await page.loadAgent(saved.id);
    page.form.patchValue({ name: 'Otro nombre', isActive: false });
    page.markDirty(); fixture.detectChanges();
    const discard = Array.from(fixture.nativeElement.querySelectorAll('ds-save-bar button') as NodeListOf<HTMLButtonElement>).find(button => button.textContent?.trim() === 'Descartar');
    expect(discard).toBeDefined();
    discard?.click(); fixture.detectChanges();
    expect(page.form.controls.name.value).toBe(saved.name);
    expect(page.form.controls.isActive.value).toBe(true);
    expect(page.dirty()).toBe(false);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.update).not.toHaveBeenCalled();
  });
  it('stages a pause from the actions menu without changing the saved status', async () => {
    const { fixture, page } = await setupSeller();
    const action = fixture.nativeElement.querySelector('.seller-activity-action') as HTMLButtonElement;
    expect(action.textContent).toContain('Pausar vendedor');
    action.click();
    fixture.detectChanges();
    expect(page.form.controls.isActive.value).toBe(false);
    expect(page.dirty()).toBe(true);
    expect(page.currentAgent()?.isActive).toBe(true);
    expect(action.textContent).toContain('Activar vendedor');
  });

  it('counts fallback channels only for the primary seller', async () => {
    const { page } = await setupSeller();
    page.agents.update(agents => [...agents, {
      id: 'second-agent', name: 'Otro vendedor', isPrimary: false, isActive: true,
      promptMode: 'guided', channelIds: ['assigned-channel'],
    }]);
    page.channels.set(['assigned-channel', 'fallback-channel'].map(id => ({
      id, type: 'WHATSAPP', healthStatus: 'CONNECTED', connectionMode: null,
      externalId: null, displayName: null, lastActiveAt: null, metadata: null,
    })));
    expect(page.assignedChannelCount()).toBe(1);
    page.agentId.set('second-agent');
    expect(page.assignedChannelCount()).toBe(1);
    page.channels.set(page.channels().filter(channel => channel.id === 'fallback-channel'));
    expect(page.assignedChannelCount()).toBe(0);
  });

  it('clears the channel error after a successful reload', async () => {
    const { page } = await setupSeller();
    const listChannels = vi.spyOn(TestBed.inject(MessagingApiService), 'listChannels');
    listChannels.mockRejectedValueOnce(new Error('offline'));
    await page.init();
    expect(page.channelsFailed()).toBe(true);
    listChannels.mockResolvedValueOnce([]);
    await page.init();
    expect(page.channelsFailed()).toBe(false);
  });

  it('preserves edits across sections and confirms before changing seller or leaving', async () => {
    const { page } = await setupSeller();
    page.markDirty();
    const confirm = vi.spyOn(TestBed.inject(DsConfirmService), 'confirm').mockResolvedValue(false);
    expect(await page.canLeave('/seller/knowledge?agent=test-agent')).toBe(true);
    expect(await page.canLeave('/seller/personality')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(page.dirty()).toBe(true);
    expect(await page.canLeave('/seller/profile?agent=another-agent')).toBe(false);
    expect(await page.canLeave('/get-started')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('lets the user keep editing when leaving with unsaved changes', async () => {
    const { page } = await setupSeller();
    page.markDirty();
    const confirm = vi.spyOn(TestBed.inject(DsConfirmService), 'confirm').mockResolvedValue(false);
    expect(await page.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalled();
    expect(page.dirty()).toBe(true);
    page.saving.set(true);
    expect(await page.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the playground closed when saving its configuration fails', async () => {
    const { page, api } = await setupSeller();
    api.update.mockRejectedValueOnce(new Error('offline'));
    page.markDirty();
    await page.openPlayground();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(page.playgroundOpen()).toBe(false);
    expect(page.dirty()).toBe(true);
  });

  it('does not label a complete configuration as sales readiness', async () => {
    const { fixture, page } = await setupSeller();
    expect(page.qualityLabel()).toBe('Configuración completa');
    expect(fixture.nativeElement.querySelector('progress')?.getAttribute('aria-label')).toBe('Avance de configuración del vendedor');
    expect(fixture.nativeElement.textContent).not.toContain('Listo para vender');
  });

  it('keeps the saved active status while a pause is still unsaved', async () => {
    const { fixture, page } = await setupSeller();
    page.form.controls.isActive.setValue(false);
    page.markDirty();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.seller__status').textContent.trim()).toBe('Activo');
    expect(fixture.nativeElement.textContent).toContain('Los cambios de actividad se aplicarán al guardar.');
    expect(page.currentAgent()?.isActive).toBe(true);
  });

  it('associates the invalid name with an inline error and does not save', async () => {
    const { fixture, page, api } = await setupSeller();
    page.form.controls.name.setValue('A');
    await page.save();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input[formControlName="name"]');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('seller-name-error');
    expect(api.update).not.toHaveBeenCalled();
  });
});

describe('playground opening recovery', () => {
  it('clears the opening error and loads a session when retried', async () => {
    const getPlaygroundSession = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(session);
    TestBed.configureTestingModule({ providers: [{ provide: AgentsApiService, useValue: { getPlaygroundSession } }] });
    const page = TestBed.runInInjectionContext(() => new SellerPlaygroundComponent());
    await page.ngOnInit();
    expect(page.error()).not.toBeNull();
    expect(page.loading()).toBe(false);
    expect(page.session()).toBeNull();
    await page.loadSession();
    expect(page.error()).toBeNull();
    expect(page.session()?.id).toBe('test-session');
    expect(page.loading()).toBe(false);
  });

  it('does not send without a session after an opening failure', async () => {
    const sendPlaygroundMessage = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: AgentsApiService, useValue: { getPlaygroundSession: async () => { throw new Error('offline'); }, sendPlaygroundMessage } }] });
    const page = TestBed.runInInjectionContext(() => new SellerPlaygroundComponent());
    await page.ngOnInit();
    page.onDraft('Hola');
    await page.send();
    expect(sendPlaygroundMessage).not.toHaveBeenCalled();
    expect(page.draft()).toBe('Hola');
  });
});
