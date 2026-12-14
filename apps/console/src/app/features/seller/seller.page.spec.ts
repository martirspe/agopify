import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AgentAnalyticsDto, AgentsApiService, SalesAgentSummaryDto } from '../../core/api/agents-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { SellerPage } from './seller.page';
import { SellerPlaygroundComponent } from './seller-playground.component';
import { DsConfirmService, DsToastService } from '@agopify/ui';

const session = { id: 'test-session', tenantId: 'test-tenant', title: 'Prueba', createdAt: '', updatedAt: '', messages: [] };
const report: AgentAnalyticsDto = {
  windowDays: 7, sampleSize: 15, turnsReady: 14, turnsFailed: 1, handoffRate: 0.2,
  fallbackRate: 0, injectionBlocked: 1, latencyMs: { p50: 250, p95: 1200 }, lanes: {},
};

async function setupSeller(section = 'profile') {
  const api = {
    list: vi.fn(async (): Promise<SalesAgentSummaryDto[]> => []),
    get: vi.fn(),
    update: vi.fn(),
    getAnalytics: vi.fn(),
    assignChannels: vi.fn(),
  };
  const paramMap = convertToParamMap({ section });
  const queryParamMap = convertToParamMap({});
  TestBed.configureTestingModule({ imports: [SellerPage], providers: [
    provideRouter([]),
    { provide: ActivatedRoute, useValue: { paramMap: of(paramMap), queryParamMap: of(queryParamMap), snapshot: { queryParamMap } } },
    { provide: AgentsApiService, useValue: api },
    { provide: MessagingApiService, useValue: { listChannels: async () => [] } },
  ] });
  const fixture = TestBed.createComponent(SellerPage);
  await fixture.whenStable();
  const page = fixture.componentInstance;
  page.agents.set([{ id: 'test-agent', name: 'Vendedor', isActive: true, isPrimary: true, promptMode: 'guided', channelIds: [] }]);
  page.agentId.set('test-agent');
  page.form.patchValue({ name: 'Vendedor', isActive: true });
  fixture.detectChanges();
  return { fixture, page, api };
}

beforeEach(() => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('seller configuration feedback', () => {
  it('previews the live identity and saves the welcome options for this agent', async () => {
    const { fixture, page, api } = await setupSeller();
    page.form.patchValue({ name: 'Ago', companyName: 'Puro Perú', initialMessage: ' Atención cálida ', useEmojis: false });
    fixture.detectChanges();
    const preview = fixture.nativeElement.querySelector('.seller-welcome-preview__conversation p') as HTMLElement;
    expect(preview.textContent).toBe('¡Hola! Soy Ago, el asistente virtual de Puro Perú.');
    api.update.mockResolvedValue({ ...page.form.getRawValue(), id: 'test-agent' });
    await page.save();
    expect(api.update).toHaveBeenCalledWith('test-agent', expect.objectContaining({ initialMessage: 'Atención cálida', useEmojis: false }));
  });

  it('confirms a successful profile save in the shared toast', async () => {
    const { page, fixture, api } = await setupSeller();
    const toast = vi.spyOn(TestBed.inject(DsToastService), 'success');
    api.update.mockResolvedValue({
      ...page.form.getRawValue(), id: 'test-agent', tenantId: 'test-tenant',
      isPrimary: true, channelIds: [], aiRuntimeMode: 'inherit',
    });

    await page.save();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(toast).toHaveBeenCalledWith('Agente actualizado', 'Los cambios se aplican desde el próximo mensaje.');
    expect(host.querySelector('.tw\\:feedback-success')).toBeNull();
  });

  it('discards configuration changes locally and restores the last loaded seller', async () => {
    const { page, fixture, api } = await setupSeller();
    const saved = {
      ...page.form.getRawValue(), id: 'test-agent', tenantId: 'test-tenant',
      isPrimary: true, channelIds: [], aiRuntimeMode: 'inherit',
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
    expect(action.textContent).toContain('Pausar agente');
    action.click();
    fixture.detectChanges();
    expect(page.form.controls.isActive.value).toBe(false);
    expect(page.dirty()).toBe(true);
    expect(page.currentAgent()?.isActive).toBe(true);
    expect(action.textContent).toContain('Activar agente');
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

  it('shows the current channel owner and refreshes the profile after reassigning', async () => {
    const { fixture, page, api } = await setupSeller();
    const selectedAgent = page.agents()[0];
    const otherAgent = { ...selectedAgent, id: 'other-agent', name: 'Sofía', isPrimary: false, channelIds: ['wa'] };
    page.agents.set([selectedAgent, otherAgent]);
    page.channels.set([{
      id: 'wa', type: 'WHATSAPP', healthStatus: 'CONNECTED', connectionMode: null,
      externalId: null, displayName: null, lastActiveAt: null, metadata: null,
    }]);
    api.list.mockResolvedValue([{ ...selectedAgent, channelIds: ['wa'] }, { ...otherAgent, channelIds: [] }]);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const assignment = host.querySelector<HTMLInputElement>('.channel-list input')!;
    expect(host.querySelector('.channel-list')?.textContent).toContain('Lo atiende Sofía');
    expect(assignment.checked).toBe(false);
    assignment.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.assignChannels).toHaveBeenCalledWith('test-agent', ['wa']);
    expect(host.querySelector('.channel-list')?.textContent).toContain('Lo atiende este agente');
    expect(assignment.checked).toBe(true);
    expect(page.dirty()).toBe(false);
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

  it('keeps the last activity summary when a refresh fails', async () => {
    const { page, fixture, api } = await setupSeller('advanced');
    api.getAnalytics.mockResolvedValueOnce(report).mockRejectedValueOnce(new Error('offline'));
    await page.loadAnalytics();
    await page.loadAnalytics();
    fixture.detectChanges();
    expect(page.analytics()).toEqual(report);
    expect(fixture.nativeElement.textContent).toContain('Sigues viendo el último resumen cargado');
    expect(fixture.nativeElement.textContent).toContain('Mediana (p50)');
  });

  it('does not show activity from the previous agent after a switch', async () => {
    const { page, api } = await setupSeller('advanced');
    let finishOldReport!: (value: AgentAnalyticsDto) => void;
    const oldReport = new Promise<AgentAnalyticsDto>((resolve) => { finishOldReport = resolve; });
    const newReport = { ...report, sampleSize: 3 };
    api.getAnalytics.mockReturnValueOnce(oldReport).mockResolvedValueOnce(newReport);
    const oldRequest = page.loadAnalytics();
    api.get.mockResolvedValue({ ...page.form.getRawValue(), id: 'next-agent' });
    await page.loadAgent('next-agent');
    finishOldReport(report);
    await oldRequest;
    expect(api.getAnalytics).toHaveBeenLastCalledWith('next-agent', 7);
    expect(page.analytics()).toEqual(newReport);
  });

  it('preserves edits across sections and confirms before changing seller or leaving', async () => {
    const { page } = await setupSeller();
    page.markDirty();
    const confirm = vi.spyOn(TestBed.inject(DsConfirmService), 'confirm').mockResolvedValue(false);
    expect(await page.canLeave('/seller/personality')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(page.dirty()).toBe(true);
    expect(await page.canLeave('/seller/profile?agent=another-agent')).toBe(false);
    expect(await page.canLeave('/knowledge')).toBe(false);
    expect(await page.canLeave('/')).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(3);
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

  it('offers to connect a channel when the agent has none', async () => {
    const { fixture } = await setupSeller();
    expect(fixture.nativeElement.querySelector('ds-page-header')?.textContent).toContain('Ago');
    expect(fixture.nativeElement.querySelector('.seller-channels-empty a')?.getAttribute('href')).toBe('/channels');
  });

  it('opens the conversation test from the page header', async () => {
    const { fixture, page } = await setupSeller();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('ds-page-header button')!.click();
    expect(page.playgroundOpen()).toBe(true);
  });

  it('keeps the saved active status while a pause is still unsaved', async () => {
    const { fixture, page } = await setupSeller();
    page.form.controls.isActive.setValue(false);
    page.markDirty();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.seller__status').textContent.trim()).toBe('Activo');
    expect(fixture.nativeElement.textContent).toContain('El agente se pausará al guardar.');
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

  it('shows a pending example once and restores it to the composer after a failed send', async () => {
    let rejectSend!: (reason: Error) => void;
    const sendPlaygroundMessage = vi.fn(() => new Promise((_resolve, reject) => { rejectSend = reject; }));
    TestBed.configureTestingModule({ providers: [{
      provide: AgentsApiService,
      useValue: { getPlaygroundSession: async () => session, sendPlaygroundMessage },
    }] });
    const page = TestBed.runInInjectionContext(() => new SellerPlaygroundComponent());
    await page.ngOnInit();
    const text = page.suggestions[0].text;
    const send = page.send(text);
    expect(page.pendingText()).toBe(text);
    expect(page.canCompose()).toBe(false);
    await page.send(text);
    expect(sendPlaygroundMessage).toHaveBeenCalledTimes(1);

    rejectSend(new Error('offline'));
    await send;
    expect(page.pendingText()).toBe('');
    expect(page.draft()).toBe(text);
    expect(page.error()).toContain('No se pudo enviar');
    expect(page.canCompose()).toBe(true);
  });

  it('keeps the next draft when an example finishes sending', async () => {
    const sendPlaygroundMessage = vi.fn().mockResolvedValue({ session });
    TestBed.configureTestingModule({ providers: [{
      provide: AgentsApiService,
      useValue: { getPlaygroundSession: async () => session, sendPlaygroundMessage },
    }] });
    const page = TestBed.runInInjectionContext(() => new SellerPlaygroundComponent());
    await page.ngOnInit();
    page.onDraft('Mi pregunta');
    const sending = page.send(page.suggestions[0].text);
    expect(page.draft()).toBe('Mi pregunta');
    page.onDraft('Mi pregunta sobre la entrega');
    await sending;
    expect(page.draft()).toBe('Mi pregunta sobre la entrega');
  });
});
