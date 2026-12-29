import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import {
  MarketingApiService,
  type CampaignSimulatedExecution,
  type MarketingCampaign,
} from '../../core/api/marketing-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { MarketingCampaignsComponent } from './marketing-campaigns.component';

it('saves the selected configuration and simulates only the saved revision', async () => {
  const draft = {
    id: 'campaign',
    name: 'Promo',
    description: null,
    objective: 'PROMOTE_PRODUCTS',
    senderId: 'sender',
    audienceId: 'audience',
    templateId: 'template',
    status: 'DRAFT' as const,
    scheduledAt: null as string | null,
    revision: 1,
  };
  const schedule = {
    localDateTime: '2099-07-15T23:30',
    timeZone: 'America/Lima',
    window: { start: '22:00', end: '06:00' },
    quietHours: { start: '00:00', end: '04:00' },
    recurrence: 'WEEKLY',
    remainingOccurrences: 3,
  };
  const scheduledAt = '2099-07-16T04:30:00.000Z';
  const api = {
    campaigns: vi.fn(async () => [draft]),
    audiences: vi.fn(async () => [{ id: 'audience', name: 'Compradores' }]),
    templateCatalog: vi.fn(async () => ({
      templates: [{ id: 'template', name: 'oferta', language: 'es' }],
    })),
    campaignContentRequirements: vi.fn(async () => ({
      variables: [{ key: 'BODY:cliente', label: 'Cuerpo · cliente', kind: 'TEXT' }],
      mediaFormat: 'IMAGE',
      supported: true,
    })),
    saveCampaign: vi.fn(async () => ({
      ...draft,
      revision: 2,
      scheduledAt,
      scheduleLocalDateTime: schedule.localDateTime,
      windowStart: schedule.window.start,
      windowEnd: schedule.window.end,
      quietStart: schedule.quietHours.start,
      quietEnd: schedule.quietHours.end,
      recurrence: schedule.recurrence,
      remainingOccurrences: schedule.remainingOccurrences,
      budgetCents: 125,
      scheduleTimeZone: schedule.timeZone,
    })),
    controlCampaignSimulation: vi
      .fn()
      .mockResolvedValueOnce({ ...draft, scheduledAt, status: 'PAUSED', revision: 3 })
      .mockResolvedValueOnce({ ...draft, scheduledAt, status: 'DRAFT', revision: 4 })
      .mockResolvedValueOnce({ ...draft, scheduledAt, status: 'CANCELLED', revision: 7 }),
    campaignSimulatedExecutions: vi.fn(async (): Promise<CampaignSimulatedExecution[]> => []),
    executeCampaignSimulation: vi.fn(async () => ({
      revision: 4,
      status: 'COMPLETED',
      scheduledAt,
      executedAt: scheduledAt,
      result: { simulatedRecipients: 1, issues: [] },
    })),
    simulateCampaign: vi.fn(async (_campaign: unknown, controlPercent?: number) => ({
      valid: true,
      experiment: controlPercent === undefined ? undefined : {
        controlPercent, sampleSize: 1, counts: { A: 1, B: 0, CONTROL: 0 },
      },
      cost: {
        source: 'SYNTHETIC',
        currency: 'PEN',
        budgetCents: 125,
        estimate: { rateId: 'TEST', unitCents: 25, recipients: 1, totalCents: 25 },
        remainingCents: 100,
        exceedsBudget: false,
      },
      schedule: { ...schedule, scheduledAt },
      preview: { header: null, body: 'Hola Cliente de prueba', mediaFormat: 'IMAGE' },
      audience: {
        selected: 2,
        eligible: 1,
        excluded: 1,
        frequencyLimit: 2,
        excludedByFrequency: 1,
      },
      issues: [],
      warnings: [],
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MarketingApiService, useValue: api },
      {
        provide: MessagingApiService,
        useValue: {
          listChannels: async () => [
            { id: 'sender', type: 'WHATSAPP', displayName: 'Primero' },
            { id: 'second', type: 'WHATSAPP', displayName: 'Segundo' },
          ],
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MarketingCampaignsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === label,
    )!;
  fixture.detectChanges();
  button('Cargar campañas').click();
  await render();
  const seed = { handle: 'polo', name: 'Polo', priceCents: 3000, currency: 'PEN', priceVaries: false };
  const searchProducts = vi.fn(async () => [seed, { ...seed, handle: 'camisa', name: 'Camisa' }]);
  const recommendProducts = vi.fn(async () => ({
    seed,
    items: [{ reason: 'bought-together', product: { ...seed, handle: 'bolso', name: 'Bolso', priceCents: 2590 } }],
  }));
  Object.assign(api, { searchProducts, recommendProducts });
  button('Recomendar productos con Ago').click();
  await render();
  const query = host.querySelector<HTMLInputElement>('app-ago-products input')!;
  query.value = ' Polo ';
  query.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  button('Buscar productos').click();
  await render();
  expect(searchProducts).toHaveBeenCalledWith('Polo');
  button('Ver recomendaciones').click();
  await render();
  expect(recommendProducts).toHaveBeenCalledWith('polo');
  expect(host.textContent).toContain('Comprado junto al producto de referencia');
  expect(host.textContent).toContain('Bolso');
  expect(host.textContent).toContain('PEN');
  const select = host.querySelector<HTMLSelectElement>('app-ago-products select')!;
  select.value = 'camisa';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  expect(host.textContent).not.toContain('Bolso');
  expect(api.saveCampaign).not.toHaveBeenCalled();
  button('Editar Promo').click();
  await render();
  expect(host.querySelector('app-ago-products')).toBeNull();
  expect(api.templateCatalog).toHaveBeenCalledWith('sender');
  const sender = [...host.querySelectorAll('select')].find((select) =>
    [...select.options].some((option) => option.textContent?.trim() === 'Segundo'),
  )!;
  sender.selectedIndex = 2;
  sender.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  expect(api.templateCatalog).toHaveBeenLastCalledWith('second');
  expect(button('Validar borrador').disabled).toBe(true);

  const template = [...host.querySelectorAll('select')].find((select) =>
    [...select.options].some((option) => option.textContent?.trim() === 'oferta · es'),
  )!;
  expect(template.selectedIndex).toBe(0);
  template.selectedIndex = 1;
  template.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  expect(api.campaignContentRequirements).toHaveBeenLastCalledWith('second', 'template');
  const variable = host.querySelector<HTMLInputElement>('input[maxlength="1024"]')!;
  variable.value = 'Cliente de prueba';
  variable.dispatchEvent(new Event('input', { bubbles: true }));
  const media = host.querySelector<HTMLInputElement>('input[type="url"]')!;
  media.value = 'https://assets.example.test/banner.png';
  media.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  const scheduling = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  scheduling.click();
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  const dateTime = host.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;
  dateTime.value = schedule.localDateTime;
  dateTime.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  const times = host.querySelectorAll<HTMLInputElement>('input[type="time"]');
  const setTime = (index: number, value: string) => {
    times[index].value = value;
    times[index].dispatchEvent(new Event('input', { bubbles: true }));
  };
  setTime(0, schedule.window.start);
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  setTime(1, schedule.window.start);
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  setTime(1, schedule.window.end);
  setTime(2, schedule.quietHours.start);
  setTime(3, schedule.quietHours.end);
  const recurrence = host.querySelector<HTMLOptionElement>('option[value="WEEKLY"]')!;
  recurrence.selected = true;
  recurrence.closest('select')!.dispatchEvent(new Event('change', { bubbles: true }));
  await render();
  const count = host.querySelector<HTMLInputElement>('input[max="365"]')!;
  count.value = '1';
  count.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  count.value = '3';
  count.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  const budget = host.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
  budget.value = '1,251';
  budget.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  budget.value = '1,25';
  budget.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  const limit = host.querySelector<HTMLInputElement>('input[type="number"][max="100"]')!;
  limit.value = '0';
  limit.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  expect(button('Guardar borrador').disabled).toBe(true);
  limit.value = '2';
  limit.dispatchEvent(new Event('input', { bubbles: true }));
  await render();
  button('Guardar borrador').click();
  await render();
  expect(api.saveCampaign).toHaveBeenCalledWith(
    expect.objectContaining({
      senderId: 'second',
      audienceId: 'audience',
      templateId: 'template',
      templateVariables: [{ key: 'BODY:cliente', value: 'Cliente de prueba' }],
      headerMediaFormat: 'IMAGE',
      headerMediaUrl: 'https://assets.example.test/banner.png',
      schedule,
      frequencyLimit: 2,
      budgetCents: 125,
    }),
    draft,
  );
  button('Validar borrador').click();
  await render();
  expect(host.textContent).toContain('Exclusiones por frecuencia en la simulación · 1');
  expect(api.simulateCampaign).toHaveBeenCalledWith(expect.objectContaining({ revision: 2 }));
  expect(host.textContent).toContain('1 elegibles');
  expect(host.textContent).toContain('Excluidos por frecuencia 1');
  expect(host.textContent).toContain('Estimación con tarifa sintética');
  expect(budget.value).toBe('1.25');
  expect(host.textContent).toContain('2099-07-16 04:30 UTC');
  expect(host.textContent).toContain('3 fechas restantes');
  expect(host.textContent).toContain('Ventana de envío 22:00–06:00');
  expect(host.textContent).toContain('Horario silencioso 00:00–04:00');
  expect(Array.from(times, (input) => input.value)).toEqual(['22:00', '06:00', '00:00', '04:00']);
  expect(host.textContent).toContain('Hola Cliente de prueba');
  expect(host.textContent).toContain('Los envíos están desactivados');
  const experiment = [...host.querySelectorAll('select')].find(select =>
    [...select.options].some(option => option.textContent?.includes('10 % de control')),
  )!;
  experiment.selectedIndex = 2;
  experiment.dispatchEvent(new Event('change'));
  await render();
  button('Validar borrador').click();
  await render();
  expect(api.simulateCampaign).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 2 }), 10);
  expect(host.textContent).toContain('Distribución simulada de 1 destinatarios elegibles');
  expect(host.textContent).toContain('Grupo A · 1 · Grupo B · 0');
  button('Pausar programación').click();
  await render();
  expect(api.controlCampaignSimulation).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 2 }),
    'pause',
  );
  expect(button('Ejecutar simulación programada')).toBeUndefined();
  expect(button('Guardar borrador')).toBeUndefined();
  button('Reanudar programación').click();
  await render();
  expect(api.controlCampaignSimulation).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 3 }),
    'resume',
  );
  button('Cancelar programación').click();
  await render();
  expect(api.controlCampaignSimulation).toHaveBeenCalledTimes(2);
  button('Volver').click();
  await render();
  button('Ejecutar simulación programada').click();
  await render();
  expect(api.executeCampaignSimulation).toHaveBeenCalledWith(
    expect.objectContaining({ revision: 4 }),
  );
  expect(host.textContent).toContain('Simulación completada');
  expect(host.textContent).toContain('1 destinatarios simulados');
  expect(button('Cancelar programación')).toBeUndefined();
  api.campaigns.mockResolvedValueOnce([{ ...draft, scheduledAt, revision: 6 }]);
  button('Recargar lista').click();
  await render();
  button('Editar Promo').click();
  await render();
  button('Cancelar programación').click();
  await render();
  button('Confirmar cancelación').click();
  await render();
  expect(api.controlCampaignSimulation).toHaveBeenLastCalledWith(
    expect.objectContaining({ revision: 6 }),
    'cancel',
  );
  expect(button('Reanudar programación')).toBeUndefined();
  expect(button('Ejecutar simulación programada')).toBeUndefined();
});

it('offers a manual retry for a technical failure and refreshes its outcome', async () => {
  const failed = {
    id: 'campaign',
    name: 'Prueba',
    description: null,
    objective: null,
    senderId: null,
    audienceId: null,
    templateId: null,
    templateVariables: [],
    headerMediaFormat: null,
    headerMediaUrl: null,
    budgetCents: null,
    status: 'DRAFT' as const,
    revision: 5,
    scheduledAt: '2000-01-01T10:00:00Z',
    scheduleLocalDateTime: '2000-01-01T10:00',
    scheduleTimeZone: 'UTC',
    simulationJob: { status: 'FAILED', revision: 5 },
  };
  const pending = { ...failed, revision: 6, simulationJob: { status: 'PENDING', revision: 6 } };
  const api = {
    campaigns: vi.fn(async () => [failed]),
    audiences: vi.fn(async () => []),
    campaignSimulatedExecutions: vi.fn(async (): Promise<CampaignSimulatedExecution[]> => []),
    controlCampaignSimulation: vi.fn(async () => pending),
    campaign: vi.fn(async (): Promise<MarketingCampaign> => ({
      ...pending,
      simulationJob: { status: 'COMPLETED', revision: 6 },
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MarketingApiService, useValue: api },
      { provide: MessagingApiService, useValue: { listChannels: async () => [] } },
    ],
  });
  const fixture = TestBed.createComponent(MarketingCampaignsComponent);
  const host: HTMLElement = fixture.nativeElement;
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.trim().startsWith(label),
    );
  const click = async (label: string) => {
    button(label)!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  fixture.detectChanges();
  await click('Cargar campañas');
  await click('Editar Prueba');
  expect(button('Ejecutar simulación programada')).toBeUndefined();
  expect(host.textContent).toContain('fallo técnico');
  await click('Reintentar simulación');
  expect(api.controlCampaignSimulation).toHaveBeenCalledWith(failed, 'retry');
  expect(button('Reintentar simulación')).toBeUndefined();
  expect(host.textContent).toContain('Simulación pendiente');
  await click('Recargar ejecuciones');
  expect(api.campaign).toHaveBeenCalledWith(failed.id);
  expect(host.textContent).not.toContain('Simulación pendiente');
  const nextSchedule = {
    revision: 7,
    localDateTime: '2000-01-02T10:00',
    timeZone: 'UTC',
    scheduledAt: '2000-01-02T10:00:00Z',
    remainingOccurrences: 2,
  };
  api.campaignSimulatedExecutions.mockResolvedValueOnce([
    {
      revision: 6,
      status: 'COMPLETED',
      executedAt: failed.scheduledAt,
      scheduledAt: failed.scheduledAt,
      result: {
        nextSchedule,
        issues: [],
        simulatedRecipients: 1,
        mode: 'SIMULATED',
        audience: null,
        warnings: [],
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
        cost: {
          source: 'SYNTHETIC',
          currency: 'PEN',
          budgetCents: null,
          estimate: null,
          remainingCents: null,
          exceedsBudget: false,
        },
      },
    },
  ]);
  api.campaign.mockResolvedValue({
    ...pending,
    revision: 7,
    scheduledAt: nextSchedule.scheduledAt,
    scheduleLocalDateTime: nextSchedule.localDateTime,
    recurrence: 'DAILY',
    remainingOccurrences: 2,
    simulationJob: { status: 'PENDING', revision: 7 },
  });
  await click('Recargar ejecuciones');
  expect(host.textContent).toContain('Simulación pendiente · Revisión 7');
  expect(host.querySelector<HTMLInputElement>('input[type="datetime-local"]')?.value).toBe(
    nextSchedule.localDateTime,
  );
  const date = host.querySelector<HTMLInputElement>('input[type="datetime-local"]')!;
  date.value = '2099-01-01T11:00';
  date.dispatchEvent(new Event('input', { bubbles: true }));
  await fixture.whenStable();
  fixture.detectChanges();
  await click('Recargar ejecuciones');
  expect(date.value).toBe('2099-01-01T11:00');
  expect(button('Validar borrador')?.disabled).toBe(true);
});
