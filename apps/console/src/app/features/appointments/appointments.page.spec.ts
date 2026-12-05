import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { DsConfirmService, DsToastComponent, DsToastService } from '@agopify/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentsApiService, type AppointmentSlot } from '../../core/api/appointments-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { AppointmentsPage } from './appointments.page';

const available: AppointmentSlot = {
  id: 'available', startsAt: '2099-02-18T21:00:00Z', endsAt: '2099-02-18T21:45:00Z',
  timeZone: 'America/Lima', bookedAt: null, bookingCode: null, bookedConversationId: null,
  bookedServiceName: null, bookedPriceCents: null, bookedCurrency: null,
  releasedAt: null, rescheduledToId: null,
  product: { name: 'Asesoría inicial' }, channel: { displayName: 'WhatsApp principal' },
  professional: null,
};
const booked: AppointmentSlot = {
  ...available, id: 'booked', bookedAt: '2099-02-01T10:00:00Z', bookingCode: '0abc123d',
  bookedConversationId: 'conversation-1', bookedServiceName: 'Sesión confirmada',
  bookedPriceCents: 7500, bookedCurrency: 'PEN',
};

async function setup(canManage = true, slots: AppointmentSlot[] = []) {
  const api = {
    list: vi.fn().mockResolvedValue(slots),
    options: vi.fn().mockResolvedValue({
      channels: [{ id: 'channel-1', displayName: 'WhatsApp principal' }],
      services: [{ id: 'service-1', name: 'Asesoría inicial', durationMinutes: 45 }],
      professionals: [],
    }),
    create: vi.fn().mockResolvedValue(available),
    createProfessional: vi.fn(),
    withdraw: vi.fn().mockResolvedValue(undefined),
    rescheduleOptions: vi.fn().mockResolvedValue([]),
    reschedule: vi.fn().mockResolvedValue(undefined),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  const confirm = { confirm: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({
    imports: [AppointmentsPage],
    providers: [
      provideRouter([{ path: '', component: AppointmentsPage }]),
      { provide: AuthApiService, useValue: { isManager: () => canManage } },
      { provide: AppointmentsApiService, useValue: api },
      { provide: DsConfirmService, useValue: confirm },
    ],
  });
  const fixture = TestBed.createComponent(AppointmentsPage);
  fixture.detectChanges();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { api, confirm, fixture, host };
}

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('AppointmentsPage', () => {
  it('loads no agenda data for members without management permissions', async () => {
    const { api, host } = await setup(false);
    expect(host.textContent).toContain('propietarios y administradores');
    expect(host.querySelector('form')).toBeNull();
    expect(api.list).not.toHaveBeenCalled();
    expect(api.options).not.toHaveBeenCalled();
  });

  it('publishes in Lima time and displays the slot returned by the agenda', async () => {
    const { api, fixture, host } = await setup();
    expect(host.textContent).toContain('Aún no tienes horarios publicados');
    expect(host.querySelector('[aria-label="Publicar horario"]')).toBeNull();
    Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Publicar un horario')!.click();
    fixture.detectChanges();
    api.list.mockResolvedValue([available]);
    const input = host.querySelector<HTMLInputElement>('input[type=datetime-local]')!;
    input.value = '2099-02-18T16:00';
    input.dispatchEvent(new Event('input'));
    host.querySelector<HTMLButtonElement>('button[form="appointment-publish-form"]')!.click();
    await vi.waitFor(() => expect(fixture.componentInstance.publishing()).toBe(false));
    fixture.detectChanges();

    expect(api.create).toHaveBeenCalledWith({
      channelId: 'channel-1', productId: 'service-1', startsAt: '2099-02-18T16:00:00-05:00', timeZone: 'America/Lima',
    });
    await Promise.resolve();
    expect(TestBed.inject(DsToastService).politeAnnouncement()).toContain('Horario publicado');
    expect(host.textContent).toContain('Disponible');
    expect(host.querySelector('dialog')).toBeNull();
    expect(fixture.componentInstance.form.controls.localStart.value).toBe('');
  });

  it('keeps the draft when the server rejects an overlapping slot', async () => {
    const { api, fixture, host } = await setup();
    fixture.componentInstance.publishOpen.set(true);
    api.create.mockRejectedValue(new HttpErrorResponse({
      status: 409, error: { message: 'Ese horario se superpone con otro de la agenda.' },
    }));
    fixture.componentInstance.form.controls.localStart.setValue('2099-02-18T16:00');
    await fixture.componentInstance.publish();
    fixture.detectChanges();
    expect(host.textContent).toContain('Ese horario se superpone');
    expect(host.querySelector('dialog')).not.toBeNull();
    expect(fixture.componentInstance.form.controls.localStart.value).toBe('2099-02-18T16:00');
  });

  it('selects the newly created professional when publishing a slot', async () => {
    const { api, fixture } = await setup();
    const page = fixture.componentInstance;
    api.createProfessional.mockResolvedValue({ id: 'professional-1', displayName: 'Ana Luna' });
    page.professionalName.setValue('  Ana Luna ');
    await page.addProfessional();
    expect(api.createProfessional).toHaveBeenCalledWith('Ana Luna');
    page.form.controls.localStart.setValue('2099-02-18T16:00');
    await page.publish();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ professionalId: 'professional-1' }));
  });

  it('links confirmed appointments to their conversation and withdraws only a selected available slot', async () => {
    const { api, confirm, fixture, host } = await setup(true, [available, booked]);
    const rows = host.querySelectorAll('li');
    expect(rows[1].textContent).toContain('Reservado');
    expect(rows[1].textContent).toContain('0ABC123D');
    expect(rows[1].querySelector('a')?.getAttribute('href')).toBe('/messages?conversation=conversation-1');
    expect(rows[1].textContent).not.toContain('Retirar');
    const withdraw = rows[0].querySelector('button')!;
    expect(withdraw.getAttribute('aria-label')).toContain('Retirar horario de Asesoría inicial');
    confirm.confirm.mockResolvedValueOnce(false);
    withdraw.click();
    await vi.waitFor(() => expect(fixture.componentInstance.withdrawing()).toBeNull());
    expect(api.withdraw).not.toHaveBeenCalled();
    withdraw.click();
    await vi.waitFor(() => expect(fixture.componentInstance.withdrawing()).toBeNull());
    fixture.detectChanges();
    expect(api.withdraw).toHaveBeenCalledWith('available');
    expect(host.querySelectorAll('li')).toHaveLength(1);
  });

  it('changes a confirmed appointment to an offered time and offers to open its chat', async () => {
    const { api, fixture, host } = await setup(true, [booked]);
    api.rescheduleOptions.mockResolvedValue([available]);
    const move = Array.from(host.querySelectorAll('button')).find((button) => button.textContent?.trim() === 'Reprogramar')!;
    move.click();
    await vi.waitFor(() => expect(fixture.componentInstance.editor()?.options?.length).toBe(1));
    fixture.detectChanges();
    const form = host.querySelector<HTMLFormElement>('[aria-label="Reprogramar cita"]')!;
    const select = form.querySelector('select')!;
    select.value = available.id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(select.selectedOptions[0]?.textContent).toContain('2099');
    api.list.mockResolvedValue([{ ...booked, releasedAt: booked.bookedAt, rescheduledToId: available.id }]);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(api.reschedule).toHaveBeenCalledWith(booked.id, available.id));
    await vi.waitFor(() => expect(fixture.componentInstance.changingBooking()).toBe(false));
    fixture.detectChanges();
    expect(host.textContent).toContain('Reprogramada');
    await Promise.resolve();
    const toast = TestBed.createComponent(DsToastComponent);
    toast.detectChanges();
    expect(toast.nativeElement.querySelector('a')?.textContent).toContain('Avisar al cliente');
  });

  it('asks for confirmation before cancelling and refreshes the cancelled status', async () => {
    const { api, confirm, fixture, host } = await setup(true, [booked]);
    confirm.confirm.mockResolvedValueOnce(false);
    await fixture.componentInstance.cancelBooking(booked);
    expect(api.cancel).not.toHaveBeenCalled();
    api.list.mockResolvedValue([{ ...booked, releasedAt: booked.bookedAt }]);
    await fixture.componentInstance.cancelBooking(booked);
    fixture.detectChanges();
    expect(api.cancel).toHaveBeenCalledWith(booked.id);
    expect(host.querySelector('li')?.textContent).toContain('Cancelada');
    expect(host.querySelector('li')?.textContent).not.toContain('Reprogramar');
  });

  it('filters the agenda by URL status and distinguishes empty results', async () => {
    const { fixture, host } = await setup(true, [available, booked]);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?status=booked');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('select')?.value).toBe('booked');
    expect(host.querySelectorAll('li')).toHaveLength(1);
    expect(host.querySelector('li')?.textContent).toContain('Sesión confirmada');

    await fixture.componentInstance.setStatus('cancelled');
    fixture.detectChanges();
    expect(router.url).toBe('/?status=cancelled');
    expect(host.textContent).toContain('No hay horarios con este estado');
    expect(host.textContent).not.toContain('Aún no tienes horarios publicados');

    await fixture.componentInstance.setStatus(null);
    fixture.detectChanges();
    expect(router.url).toBe('/');
    expect(host.querySelectorAll('li')).toHaveLength(2);
  });

  it('keeps the visible agenda when refreshing fails and recovers on retry', async () => {
    const { api, fixture, host } = await setup(true, [available]);
    api.list.mockRejectedValueOnce(new Error('Network error'));
    await fixture.componentInstance.load();
    fixture.detectChanges();
    expect(host.textContent).toContain('No pudimos actualizar la agenda');
    expect(host.querySelector('li')?.textContent).toContain('Asesoría inicial');

    await fixture.componentInstance.load();
    fixture.detectChanges();
    expect(host.textContent).not.toContain('No pudimos actualizar la agenda');
  });

  it('groups slots by their start date in Lima even when stored in another time zone', async () => {
    const { host } = await setup(true, [available, {
      ...booked, startsAt: '2099-02-19T02:00:00Z', endsAt: '2099-02-19T02:45:00Z', timeZone: 'Europe/Madrid',
    }]);
    expect(host.querySelectorAll('h3')).toHaveLength(1);
    expect(host.querySelector('h3')?.textContent).toContain('18 de febrero');
    expect(host.querySelectorAll('time')[1]?.textContent).toContain('9:00');
  });
});
