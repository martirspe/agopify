import { DsToastService } from '@agopify/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, viewChild } from '@angular/core';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';
import { InboxStreamService } from '../../core/api/inbox-stream.service';
import { MessagingApiService, type ConversationDetail, type MessageTemplate } from '../../core/api/messaging-api.service';
import { OrdersApiService } from '../../core/api/orders-api.service';
import { MessagesPage } from './messages.page';
import { ConsoleAssistantApiService } from '../../core/api/console-assistant-api.service';
import { ConsoleAssistantLayoutService } from '../../layout/console-assistant-layout.service';
import { HomeAssistantPanel } from '../get-started/home-assistant.panel';

@Component({
  imports: [MessagesPage, HomeAssistantPanel],
  template: `
    <app-messages-page />
    @if (layout.context(); as context) {
      <app-home-assistant-panel id="console-assistant-panel" mode="dock"
        [contextContent]="context.content" (closed)="layout.closeContext()" />
    }
  `,
})
class MessagesTestHost {
  readonly layout = inject(ConsoleAssistantLayoutService);
  readonly page = viewChild.required(MessagesPage);
}

const customerMessage = { id: 'message', body: '¿Tienen café?', createdAt: '2026-10-06T00:00:00Z', direction: 'INBOUND', authorType: 'CUSTOMER' };

const thread = (id: string): ConversationDetail => ({
  id, contactName: 'Cliente de prueba', contactPhone: null, status: 'OPEN', agentEnabled: true,
  markedAsSale: false, markedUnattended: false, updatedAt: '2026-10-06T00:00:00Z',
  channel: { id: 'qa-channel', type: 'WHATSAPP', healthStatus: 'CONNECTED', displayName: null },
  messages: [], linkedOrder: null,
  messagingWindow: { canSendFreeForm: true, closesAt: null, reason: null },
});

async function setup(fail = false) {
  const queryParamMap = new BehaviorSubject(convertToParamMap({}));
  const api = {
    listConversations: vi.fn(async () => { if (fail) throw new Error('unavailable'); return []; }),
    listTemplates: vi.fn<(id: string) => Promise<MessageTemplate[]>>(async () => []),
    sendTemplate: vi.fn(async (_id: string, _payload: { templateId: string; variables: string[] }) => ({ notice: 'WhatsApp aceptó la plantilla.' })),
    getConversation: vi.fn(async (id: string) => thread(id)),
    getScoring: vi.fn<MessagingApiService['getScoring']>(async () => null),
    getCustomerProfile: vi.fn<MessagingApiService['getCustomerProfile']>(async () => ({
      lastInboundAt: null, paymentRemindersOptedOutAt: null, orders: [], paymentReminders: [],
    })),
    updateConversation: vi.fn<() => Promise<void>>(async () => { throw new Error('unavailable'); }),
    sendMessage: vi.fn(async () => ({ notice: 'Respuesta enviada. IA pausada.' })),
  };
  const assistant = {
    inboxReply: vi.fn<ConsoleAssistantApiService['inboxReply']>(async () => ({ text: 'Hola, voy a verificarlo.' })),
    ensureLoaded: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({ imports: [MessagesTestHost], providers: [
    provideRouter([]),
    { provide: ActivatedRoute, useValue: { queryParamMap } },
    { provide: MessagingApiService, useValue: api },
    { provide: OrdersApiService, useValue: { listProducts: async () => [] } },
    { provide: InboxStreamService, useValue: { events: () => NEVER } },
    { provide: ConsoleAssistantApiService, useValue: assistant },
  ] });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(MessagesTestHost);
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  return { fixture, page: fixture.componentInstance.page(), api, assistant, queryParamMap };
}

beforeEach(() => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('inbox recovery and selection', () => {
  it('restores opportunity, channel and search filters from the URL and clears them together', async () => {
    const { fixture, api, queryParamMap } = await setup();
    queryParamMap.next(convertToParamMap({
      channel: 'WHATSAPP', stage: 'PAYMENT_PENDING', opportunityStatus: 'WON', q: 'Lucía',
    }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.listConversations).toHaveBeenLastCalledWith(expect.objectContaining({
      channelType: 'WHATSAPP', stage: 'PAYMENT_PENDING', opportunityStatus: 'WON', q: 'Lucía',
    }));
    const root = fixture.nativeElement as HTMLElement;
    const status = root.querySelector<HTMLSelectElement>('select[aria-label="Estado de oportunidad"]')!;
    expect(status.value).toBe('WON');
    status.value = 'OPEN';
    status.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.listConversations).toHaveBeenLastCalledWith(expect.objectContaining({
      channelType: 'WHATSAPP', stage: 'PAYMENT_PENDING', opportunityStatus: 'OPEN', q: 'Lucía',
    }));
    expect(TestBed.inject(Router).navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: expect.objectContaining({ channel: 'WHATSAPP', stage: 'PAYMENT_PENDING', opportunityStatus: 'OPEN', q: 'Lucía' }),
    }));
    [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Limpiar filtros')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.listConversations).toHaveBeenLastCalledWith(expect.objectContaining({
      channelType: undefined, stage: undefined, opportunityStatus: undefined, q: undefined,
    }));
    expect(root.textContent).toContain('Sin conversaciones todavía');
  });

  it('loads the customer profile on demand and keeps its activity error recoverable', async () => {
    const { page, api, fixture } = await setup();
    api.getCustomerProfile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      lastInboundAt: '2026-12-11T12:00:00Z',
      paymentRemindersOptedOutAt: null,
      orders: [{ id: 'order', code: '1001', status: 'PAID', totalCents: 3000, currency: 'PEN', createdAt: '2026-12-11T12:00:00Z' }],
      paymentReminders: [{ id: 'reminder', scheduledAt: '2026-12-11T13:00:00Z', status: 'CANCELLED' }],
    });
    await page.openConversation('qa');
    fixture.detectChanges();
    expect(api.getCustomerProfile).not.toHaveBeenCalled();
    const profile = fixture.debugElement.query(By.css('ds-menu[menuId="conversation-customer-profile"]'));
    profile.triggerEventHandler('opened');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(profile.nativeElement.textContent).toContain('No se pudo cargar la actividad del cliente.');
    const retry = [...profile.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>]
      .find(button => button.textContent?.includes('Reintentar actividad'));
    retry?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getCustomerProfile.mock.calls).toEqual([['qa'], ['qa']]);
    expect(api.getScoring).toHaveBeenCalledWith('qa');
    expect(profile.nativeElement.textContent).toContain('Pedido 1001');
    expect(profile.nativeElement.textContent).toContain('Cancelado');
    expect(profile.nativeElement.textContent).toContain('Todavía no hay señales');
  });

  it('discards a profile response from the previously selected conversation', async () => {
    const { page, api, fixture } = await setup();
    type Profile = Awaited<ReturnType<MessagingApiService['getCustomerProfile']>>;
    let resolvePrevious!: (profile: Profile) => void;
    api.getCustomerProfile.mockReturnValueOnce(new Promise<Profile>(resolve => { resolvePrevious = resolve; }));
    const openProfile = () => fixture.debugElement
      .query(By.css('ds-menu[menuId="conversation-customer-profile"]')).triggerEventHandler('opened');

    await page.openConversation('first');
    fixture.detectChanges();
    openProfile();
    await page.openConversation('second');
    fixture.detectChanges();
    openProfile();
    resolvePrevious({
      lastInboundAt: null, paymentRemindersOptedOutAt: null, paymentReminders: [],
      orders: [{ id: 'previous', code: 'ANTERIOR', status: 'PAID', totalCents: 100, currency: 'PEN', createdAt: '2026-12-11T12:00:00Z' }],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.getCustomerProfile.mock.calls).toEqual([['first'], ['second']]);
    expect(fixture.nativeElement.textContent).not.toContain('ANTERIOR');
    expect(fixture.nativeElement.textContent).toContain('Esta conversación todavía no tiene pedidos confirmados.');
  });

  it('loads the selected opportunity when its panel opens', async () => {
    const { page, api, fixture } = await setup();
    api.getScoring.mockResolvedValue({
      score: 45, currentScore: 22, currentTemperature: 'WARM', asOf: '2026-12-11T12:00:00Z',
      windowDays: 30, protectCheckout: false,
      dimensions: { stage: 'DISCOVERY', opportunityStatus: 'OPEN', customerLifecycle: 'PROSPECT',
        sentiment: 'NEGATIVE', priority: 'URGENT', assignment: 'HUMAN' },
      events: [],
    });
    await page.openConversation('qa');
    fixture.detectChanges();
    expect(api.getScoring).not.toHaveBeenCalled();
    fixture.debugElement.query(By.css('ds-menu[menuId="conversation-scoring"]')).triggerEventHandler('opened');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getScoring).toHaveBeenCalledWith('qa');
    expect(fixture.nativeElement.textContent).toContain('22/100 · Tibio');
    expect(fixture.nativeElement.textContent).toContain('Urgente');
  });
  it('uses only the contact name for avatar initials', async () => {
    const { page, fixture } = await setup();
    page.conversations.set([{ ...thread('qa'), contactName: 'Lucía (ejemplo)' }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.thread-item .avatar')?.textContent?.trim()).toBe('L');
    expect(page.initials({ ...thread('qa'), contactName: 'Ángela Ruiz (Instagram)' })).toBe('ÁR');
    expect(page.initials({ ...thread('qa'), contactName: null, contactPhone: '+51 900 000 042' })).toBe('42');
  });

  it('renders a compact preview without inline WhatsApp formatting markers', async () => {
    const { page, fixture } = await setup();
    page.conversations.set([{
      ...thread('qa'),
      messages: [{ body: '*Café de prueba* S/ 30.00\nDisponible', createdAt: '2026-10-06T00:00:00Z', authorType: 'ASSISTANT' }],
    }]);
    fixture.detectChanges();
    const row: HTMLElement = fixture.nativeElement.querySelector('.thread-item');
    expect(row.querySelector('.thread-item__preview')?.textContent?.trim()).toBe('Café de prueba S/ 30.00 Disponible');
    expect(row.querySelector('.thread-item__channel')?.textContent).toContain('WhatsApp');
    expect(row.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-06T00:00:00Z');
  });

  it('routes a voice consultation to Ago while preserving the customer reply draft', async () => {
    type RecognitionResult = { resultIndex: number; results: Array<{ isFinal: boolean; 0: { transcript: string } }> };
    let recognize: ((event: RecognitionResult) => void) | null = null;
    vi.stubGlobal('SpeechRecognition', class {
      onresult: ((event: RecognitionResult) => void) | null = null;
      start() { recognize = this.onresult; }
      stop() {}
      abort() {}
    });
    vi.stubGlobal('speechSynthesis', { speak: vi.fn() });
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    const { page, api, fixture, assistant } = await setup();
    api.getConversation.mockResolvedValue({ ...thread('qa'), messages: [customerMessage] });
    await page.openConversation('qa');
    page.composer.controls.text.setValue('Borrador para el cliente');
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.thread-head__assistant').click();
    fixture.detectChanges();
    const voice: HTMLButtonElement = fixture.nativeElement.querySelector('button[aria-label="Hablar con Ago"]');
    voice.click();
    fixture.detectChanges();
    const voiceControls: HTMLElement = fixture.nativeElement.querySelector('section[aria-label="Hablar con Ago"]');
    expect(fixture.nativeElement.querySelector('dialog[aria-label="Hablar con Ago"]')).toBeNull();
    const confirm = Array.from(voiceControls.querySelectorAll('button')).find(button => button.textContent?.includes('Enviar a Ago'))!;
    expect(confirm.disabled).toBe(true);
    recognize!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Ayúdame a organizar mis pedidos' } }] });
    fixture.detectChanges();
    voiceControls.querySelector<HTMLButtonElement>('[aria-label="Pausar micrófono"]')!.click();
    fixture.detectChanges();
    expect(voiceControls.querySelector('[role="status"]')?.textContent).toContain('Micrófono en pausa');
    expect(voiceControls.querySelector('[aria-label="Transcripción"]')?.textContent).toContain('Ayúdame a organizar mis pedidos');
    expect(assistant.inboxReply).not.toHaveBeenCalled();
    confirm.click();
    expect(assistant.inboxReply).toHaveBeenCalledWith(expect.objectContaining({
      action: 'question', question: 'Ayúdame a organizar mis pedidos',
    }));
    expect(api.sendMessage).not.toHaveBeenCalled();
    expect(page.composer.controls.text.value).toBe('Borrador para el cliente');
  });

  it('inserts an Ago draft without sending it or losing the existing reply', async () => {
    const { fixture, page, api, assistant } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    const click = (label: string) => [...root.querySelectorAll('button')]
      .find(button => button.textContent?.trim() === label)!.click();
    expect(root.querySelector('.thread-head__assistant')).toBeNull();
    api.getConversation.mockResolvedValue({ ...thread('qa'), messages: [customerMessage] });
    await page.openConversation('qa');
    page.composer.controls.text.setValue('Gracias por escribir.');
    fixture.detectChanges();
    click('Ayuda de Ago');
    fixture.detectChanges();
    expect(root.querySelector('app-messages-page app-home-assistant-panel')).toBeNull();
    expect(root.querySelector('app-home-assistant-panel#console-assistant-panel')).not.toBeNull();
    expect(assistant.ensureLoaded).not.toHaveBeenCalled();
    click('Redactar respuesta');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(assistant.inboxReply).toHaveBeenCalledWith({
      action: 'draft', transcript: [{ speaker: 'customer', text: customerMessage.body }], question: undefined,
    });
    expect(page.composer.controls.text.value).toBe('Gracias por escribir.');
    click('Añadir a la respuesta');
    fixture.detectChanges();
    expect(page.composer.controls.text.value).toBe('Gracias por escribir.\n\nHola, voy a verificarlo.');
    expect(root.querySelector('#console-assistant-panel')).toBeNull();
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('ignores a pending result after switching conversations', async () => {
    const { fixture, page, api, assistant } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    api.getConversation.mockImplementation(async id => ({
      ...thread(id),
      messages: [{ ...customerMessage, id, body: id === 'first' ? '¿Tienen café?' : '¿Tienen té?' }],
    }));
    let resolveReply!: (reply: { text: string }) => void;
    assistant.inboxReply.mockReturnValue(new Promise(resolve => { resolveReply = resolve; }));
    await page.openConversation('first');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.thread-head__assistant')!.click();
    fixture.detectChanges();
    [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Resumir chat')!.click();
    expect(assistant.inboxReply).toHaveBeenCalledOnce();
    await page.openConversation('second');
    fixture.detectChanges();
    expect(root.querySelector('app-home-assistant-panel#console-assistant-panel')).not.toBeNull();
    resolveReply({ text: 'Resumen del primer chat' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('#console-assistant-panel')?.textContent).not.toContain('Resumen del primer chat');
    assistant.inboxReply.mockResolvedValue({ text: 'El cliente preguntó por el té.' });
    [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Resumir chat')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(assistant.inboxReply).toHaveBeenLastCalledWith(expect.objectContaining({
      transcript: [{ speaker: 'customer', text: '¿Tienen té?' }],
    }));
    expect(root.querySelector('#console-assistant-panel')?.textContent).toContain('El cliente preguntó por el té.');
  });

  it('prevents inserting a draft after a new customer message arrives', async () => {
    const { fixture, page, api } = await setup();
    const root: HTMLElement = fixture.nativeElement;
    api.getConversation.mockResolvedValue({ ...thread('qa'), messages: [customerMessage] });
    await page.openConversation('qa');
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.thread-head__assistant')!.click();
    fixture.detectChanges();
    [...root.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Redactar respuesta')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('#console-assistant-panel')?.textContent).toContain('Añadir a la respuesta');
    page.selected.update(thread => thread && ({
      ...thread,
      messages: [...thread.messages, { ...customerMessage, id: 'new', body: 'Me interesa llevar dos.' }],
    }));
    fixture.detectChanges();
    expect(root.querySelector('#console-assistant-panel')?.textContent).toContain('Hay mensajes nuevos.');
    expect(root.querySelector('#console-assistant-panel')?.textContent).not.toContain('Añadir a la respuesta');
    expect(page.composer.controls.text.value).toBe('');
  });

  const template: MessageTemplate = { id: 'approved', name: 'follow_up', language: 'es_PE', category: 'MARKETING', body: 'Hola {{1}}, pedido {{2}}', description: 'follow_up (es_PE)', parameterNames: ['1', '2'], namedParameters: false, unsupportedReason: null };

  it('loads the selected conversation account and requires every template variable', async () => {
    const { page, api } = await setup();
    api.listTemplates.mockResolvedValue([template]);
    await page.openConversation('qa');
    await page.loadTemplates();
    expect(api.listTemplates).toHaveBeenLastCalledWith('qa');
    await page.sendTemplate();
    expect(api.sendTemplate).not.toHaveBeenCalled();
    page.onTemplateVariable(0, 'Cliente');
    page.onTemplateVariable(1, 'ABC');
    await page.sendTemplate();
    expect(api.sendTemplate).toHaveBeenCalledWith('qa', { templateId: 'approved', variables: ['Cliente', 'ABC'] });
  });

  it('sends zero-variable templates without appending the contact name', async () => {
    const { page, api } = await setup();
    api.listTemplates.mockResolvedValue([{ ...template, body: 'Hola', parameterNames: [] }]);
    await page.openConversation('qa');
    await page.loadTemplates();
    await page.sendTemplate();
    expect(api.sendTemplate).toHaveBeenCalledWith('qa', { templateId: 'approved', variables: [] });
  });

  it('shows Meta errors and allows retry instead of presenting a load failure as empty', async () => {
    const { page, api, fixture } = await setup();
    await page.openConversation('qa');
    page.selected.update(value => value && ({ ...value, messagingWindow: { canSendFreeForm: false, closesAt: null, reason: 'Ventana cerrada' } }));
    api.listTemplates.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { message: 'Vuelve a conectar WhatsApp. (Meta 190)' } }));
    await page.loadTemplates(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Meta 190');
    expect(fixture.nativeElement.textContent).not.toContain('Esta cuenta no tiene plantillas aprobadas');
    api.listTemplates.mockResolvedValue([{ ...template, parameterNames: [] }]);
    await page.loadTemplates();
    api.sendTemplate.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { message: 'La plantilla fue pausada. (Meta 132015)' } }));
    await page.sendTemplate();
    expect(page.errorMessage()).toContain('132015');
    expect(page.sending()).toBe(false);
  });

  it('discards template responses from a previously selected conversation', async () => {
    const { page, api } = await setup();
    await page.openConversation('first');
    let resolveOld!: (value: MessageTemplate[]) => void;
    api.listTemplates.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    const pending = page.loadTemplates();
    api.listTemplates.mockResolvedValue([{ ...template, id: 'second-template' }]);
    await page.openConversation('second');
    await page.loadTemplates();
    resolveOld([template]); await pending;
    expect(page.selectedTemplateId()).toBe('second-template');
  });

  it('clears search and both filters without closing the selected conversation', async () => {
    const { page, api } = await setup();
    await page.openConversation('qa');
    page.query.set('sin coincidencias');
    page.filterSales.set(true);
    page.filterUnattended.set(true);
    page.clearFilters();
    expect(page.query()).toBe('');
    expect(page.filterSales()).toBe(false);
    expect(page.filterUnattended()).toBe(false);
    expect(page.openedConversationId()).toBe('qa');
    expect(api.listConversations).toHaveBeenLastCalledWith({
      q: undefined, unattended: undefined, salesOnly: undefined, channelType: undefined, stage: undefined, opportunityStatus: undefined,
    });
  });

  it('does not send an empty or whitespace-only manual reply', async () => {
    const { fixture, page, api } = await setup();
    await page.openConversation('qa');
    page.composer.controls.text.setValue('   ');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.composer button').disabled).toBe(true);
    await page.send();
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('preserves each reply draft when another conversation finishes sending', async () => {
    const { page, api } = await setup();
    let finishSend!: (result: { notice: string }) => void;
    api.sendMessage.mockImplementationOnce(() => new Promise(resolve => { finishSend = resolve; }));

    await page.openConversation('first');
    page.composer.controls.text.setValue('Primera respuesta');
    const sending = page.send();

    await page.openConversation('second');
    expect(page.composer.controls.text.value).toBe('');
    page.composer.controls.text.setValue('Segunda respuesta');
    finishSend({ notice: 'Respuesta enviada.' });
    await sending;

    expect(page.composer.controls.text.value).toBe('Segunda respuesta');
    expect(page.notice()).toBeNull();
    await page.openConversation('first');
    expect(page.composer.controls.text.value).toBe('');
    await page.openConversation('second');
    expect(page.composer.controls.text.value).toBe('Segunda respuesta');
  });

  it('keeps templates available and prevents free-form sending outside the window', async () => {
    const { fixture, page, api } = await setup();
    await page.openConversation('qa');
    page.selected.update((value) => value && ({ ...value, messagingWindow: { canSendFreeForm: false, closesAt: null, reason: 'Ventana cerrada' } }));
    page.composer.controls.text.setValue('Respuesta de prueba');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.composer textarea')).toBeNull();
    expect(fixture.nativeElement.querySelector('.window-notice ds-banner').textContent).toContain('plantilla aprobada');
    expect(fixture.nativeElement.querySelector('.window-notice summary').textContent).toContain('Elegir plantilla de WhatsApp');
    await page.send();
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('explains the handoff before sending and labels team messages honestly', async () => {
    const { fixture, page } = await setup();
    await page.openConversation('qa');
    page.selected.update((value) => value && ({ ...value, messages: [{ id: 'manual', body: 'Respuesta de prueba', createdAt: '2026-10-08T00:00:00Z', direction: 'OUTBOUND', authorType: 'HUMAN_OPERATOR' }] }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#composer-help').textContent).toContain('Pausar IA');
    expect(fixture.nativeElement.querySelector('.bubble footer').textContent).toContain('Equipo');
    page.selected.update((value) => value && ({ ...value, agentEnabled: false }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#composer-help').textContent).toContain('Reactivar IA');
  });

  it('renders a date separator only when the message day changes', async () => {
    const { fixture, page } = await setup();
    await page.openConversation('qa');
    const messages = [
      '2026-10-08T12:00:00',
      '2026-10-08T12:30:00',
      '2026-10-09T12:00:00',
    ].map((createdAt, index) => ({
      id: String(index), createdAt, body: 'Mensaje de prueba', direction: 'INBOUND', authorType: 'BUYER',
    }));
    page.selected.update(value => value && ({ ...value, messages }));
    fixture.detectChanges();
    const days = fixture.nativeElement.querySelectorAll('.thread-log__day');
    expect(Array.from(days, day => (day as HTMLElement).textContent?.trim())).toEqual([
      '8 de octubre de 2026',
      '9 de octubre de 2026',
    ]);
  });

  it('distinguishes failure from an empty inbox and offers retry', async () => {
    const { fixture, page, api } = await setup(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar las conversaciones');
    expect(fixture.nativeElement.textContent).not.toContain('Sin conversaciones todavía');
    api.listConversations.mockResolvedValue([]);
    (fixture.nativeElement.querySelector('ds-empty-state button') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(page.listError()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sin conversaciones todavía');
  });

  it('keeps the inbox in place when the URL changes only the open conversation', async () => {
    const { fixture, page, api, queryParamMap } = await setup();

    queryParamMap.next(convertToParamMap({ conversation: 'first' }));
    await fixture.whenStable();
    queryParamMap.next(convertToParamMap({ conversation: 'second' }));
    await fixture.whenStable();

    expect(page.selected()?.id).toBe('second');
    expect(api.listConversations).toHaveBeenCalledTimes(1);

    queryParamMap.next(convertToParamMap({ conversation: 'second', q: 'Mateo' }));
    await fixture.whenStable();

    expect(api.listConversations).toHaveBeenCalledTimes(2);
    expect(api.listConversations).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Mateo' }));
  });

  it('reserves the thread layout while another conversation is loading', async () => {
    const { fixture, page, api } = await setup();
    await page.openConversation('first');
    let finish!: (value: ConversationDetail) => void;
    api.getConversation.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));

    const opening = page.openConversation('second');
    fixture.detectChanges();

    const pane = fixture.nativeElement.querySelector('.inbox__thread') as HTMLElement;
    expect(pane.querySelector('.thread-head[aria-hidden="true"]')).not.toBeNull();
    expect(pane.querySelector('.thread-log[aria-hidden="true"]')).not.toBeNull();
    expect(pane.querySelector('.composer[aria-hidden="true"]')).not.toBeNull();
    expect(pane.querySelector('textarea')).toBeNull();

    finish(thread('second'));
    await opening;
    fixture.detectChanges();

    expect(pane.querySelector('.thread-log[role="log"]')).not.toBeNull();
    expect(pane.querySelector('textarea')).not.toBeNull();
  });

  it('keeps the last selected conversation when an earlier request resolves late', async () => {
    const { page, api } = await setup();
    let finishFirst!: (value: ConversationDetail) => void;
    api.getConversation.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const first = page.openConversation('first');
    await page.openConversation('second');
    finishFirst(thread('first'));
    await first;
    expect(page.selected()?.id).toBe('second');
    expect(page.openedConversationId()).toBe('second');
    await page.loadList(true);
    expect(page.selected()?.id).toBe('second');
  });

  it('reports a failed takeover without changing ownership or leaving controls busy', async () => {
    const { fixture, page } = await setup();
    await page.openConversation('qa');
    await page.toggleAgent();
    fixture.detectChanges();
    expect(page.selected()?.agentEnabled).toBe(true);
    expect(page.updatingThread()).toBe(false);
    await Promise.resolve();
    expect(TestBed.inject(DsToastService).errorAnnouncement()).toContain('No pudimos actualizar');
  });

  it('can return to the list while a thread request is still pending', async () => {
    const { page, api } = await setup();
    let finish!: (value: ConversationDetail) => void;
    api.getConversation.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const opening = page.openConversation('qa');
    page.closeConversation();
    finish(thread('qa')); await opening;
    expect(page.selected()).toBeNull();
    expect(page.openedConversationId()).toBeNull();
    expect(page.loadingThread()).toBe(false);
  });

  it('restores a checkbox when the server rejects the change', async () => {
    const { fixture, page } = await setup();
    await page.openConversation('qa'); fixture.detectChanges();
    const checkbox = fixture.nativeElement.querySelector('.thread-head input[type="checkbox"]') as HTMLInputElement;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(page.errorMessage()).not.toBeNull());
    expect(checkbox.checked).toBe(false);
    expect(page.selected()?.markedAsSale).toBe(false);
  });

  it('does not reopen a conversation after returning to the list during an update', async () => {
    const { page, api } = await setup();
    await page.openConversation('qa');
    api.getConversation.mockClear();
    let finish!: () => void;
    api.updateConversation.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const updating = page.toggleAgent();
    page.closeConversation();
    finish(); await updating;
    expect(page.selected()).toBeNull();
    expect(page.openedConversationId()).toBeNull();
    expect(api.getConversation).not.toHaveBeenCalled();
  });
});
