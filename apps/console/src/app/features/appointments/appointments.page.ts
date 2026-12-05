import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, signal, viewChild,
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DsNotifyDirective, DsToastComponent,
  DsLinkComponent,
  DsBannerComponent, DsButtonComponent, DsConfirmService, DsDisclosureComponent, DsEmptyStateComponent,
  DsIconComponent, DsModalDirective, DsPageFrameComponent, DsPageHeaderComponent, DsSelectComponent,
} from '@agopify/ui';
import { messageFrom } from '../../core/api/api-error';
import {
  AppointmentsApiService, type AppointmentSlot, type AppointmentSlotOptions, type AppointmentTimeSlot,
} from '../../core/api/appointments-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';

const SCHEDULING_TIME_ZONE = 'America/Lima';
const SCHEDULING_OFFSET = '-05:00';
const LOCAL_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const AGENDA_DAY_FORMAT = new Intl.DateTimeFormat('es-PE', { dateStyle: 'full', timeZone: SCHEDULING_TIME_ZONE });
const AGENDA_TIME_FORMAT = new Intl.DateTimeFormat('es-PE', { timeStyle: 'short', timeZone: SCHEDULING_TIME_ZONE });

const APPOINTMENT_STATUSES = {
  available: 'Disponible',
  booked: 'Reservado',
  rescheduled: 'Reprogramada',
  cancelled: 'Cancelada',
} as const;

function appointmentStatus(slot: AppointmentSlot): keyof typeof APPOINTMENT_STATUSES {
  if (!slot.bookedAt) return 'available';
  if (slot.rescheduledToId) return 'rescheduled';
  return slot.releasedAt ? 'cancelled' : 'booked';
}

type RescheduleEditor = {
  slotId: string;
  options: Array<{ id: string; label: string }> | null;
  error?: string;
};

function formatSlot(slot: AppointmentTimeSlot): string {
  const startsAt = new Date(slot.startsAt);
  const endsAt = new Date(slot.endsAt);
  const range = new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'full', timeStyle: 'short', timeZone: slot.timeZone,
  }).formatRange(startsAt, endsAt);
  const zone = new Intl.DateTimeFormat('es-PE', { timeZone: slot.timeZone, timeZoneName: 'longGeneric' })
    .formatToParts(startsAt).find((part) => part.type === 'timeZoneName')?.value;
  return zone ? `${range} · ${zone}` : range;
}

function formatPrice(cents: number, currency: string): string {
  return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(cents / 100);
}

@Component({
  selector: 'app-appointments-page',
  imports: [
    DsNotifyDirective,
    DsToastComponent,
    DsLinkComponent,
    FormsModule, ReactiveFormsModule, RouterLink, DsBannerComponent, DsButtonComponent, DsDisclosureComponent,
    DsEmptyStateComponent, DsIconComponent, DsModalDirective, DsPageFrameComponent,
    DsPageHeaderComponent, DsSelectComponent,
  ],
  templateUrl: './appointments.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentsPage {
  private readonly api = inject(AppointmentsApiService);
  private readonly auth = inject(AuthApiService);
  private readonly confirm = inject(DsConfirmService);
  private readonly injector = inject(Injector);
  private readonly agendaTitle = viewChild<ElementRef<HTMLElement>>('agendaTitle');
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly queryParams = toSignal(this.route.queryParamMap);
  readonly canManage = computed(() => this.auth.isManager());
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly loadError = signal(false);
  readonly publishOpen = signal(false);
  readonly formError = signal('');
  readonly changeError = signal('');
  readonly success = signal('');
  readonly changedConversationId = signal<string | null>(null);
  readonly publishing = signal(false);
  readonly addingProfessional = signal(false);
  readonly professionalError = signal('');
  readonly professionalSuccess = signal('');
  readonly withdrawing = signal<string | null>(null);
  readonly changingBooking = signal(false);
  readonly editor = signal<RescheduleEditor | null>(null);
  readonly targetSlotId = signal('');
  readonly selectedTarget = computed(() =>
    this.editor()?.options?.find((option) => option.id === this.targetSlotId()),
  );
  readonly busy = computed(() => this.loading() || this.publishing() || this.addingProfessional() || this.withdrawing() !== null || this.changingBooking());
  readonly options = signal<AppointmentSlotOptions>({ channels: [], services: [], professionals: [] });
  private readonly slots = signal<AppointmentSlot[]>([]);
  readonly statuses = Object.entries(APPOINTMENT_STATUSES);
  readonly statusFilter = computed(() => {
    const status = this.queryParams()?.get('status');
    return this.statuses.some(([value]) => value === status) ? status : null;
  });
  readonly rows = computed(() => this.slots().map((slot) => ({
    ...slot,
    title: slot.bookedServiceName ?? slot.product?.name ?? 'Servicio retirado',
    status: appointmentStatus(slot),
    dayLabel: AGENDA_DAY_FORMAT.format(new Date(slot.startsAt)),
    timeLabel: AGENDA_TIME_FORMAT.formatRange(new Date(slot.startsAt), new Date(slot.endsAt)),
    priceLabel: slot.bookedPriceCents === null || !slot.bookedCurrency
      ? null : formatPrice(slot.bookedPriceCents, slot.bookedCurrency),
  })));
  readonly visibleRows = computed(() => {
    const status = this.statusFilter();
    return status ? this.rows().filter((slot) => slot.status === status) : this.rows();
  });
  readonly days = computed(() => {
    const days = new Map<string, ReturnType<typeof this.visibleRows>>();
    for (const slot of this.visibleRows()) {
      const entries = days.get(slot.dayLabel);
      if (entries) entries.push(slot);
      else days.set(slot.dayLabel, [slot]);
    }
    return [...days];
  });
  readonly statusLabels = APPOINTMENT_STATUSES;

  private readonly forms = inject(FormBuilder).nonNullable;
  readonly professionalName = this.forms.control('', [Validators.required, Validators.maxLength(80)]);
  readonly form = this.forms.group({
    channelId: ['', Validators.required],
    productId: ['', Validators.required],
    professionalId: [''],
    localStart: ['', [Validators.required, Validators.pattern(LOCAL_MINUTE)]],
  });

  constructor() {
    void this.load();
  }

  setStatus(status: string | null): Promise<boolean> {
    this.editor.set(null);
    return this.router.navigate([], {
      relativeTo: this.route, queryParams: { status: status || null }, queryParamsHandling: 'merge',
    });
  }

  closePublish(): void {
    if (this.publishing() || this.addingProfessional()) return;
    this.publishOpen.set(false);
    this.professionalSuccess.set('');
  }

  async load(): Promise<void> {
    if (!this.canManage() || this.loading()) return;
    this.loading.set(true);
    this.loadError.set(false);
    try {
      const [slots, options] = await Promise.all([this.api.list(), this.api.options()]);
      this.slots.set(slots);
      this.options.set(options);
      const openOnEntry = !this.loaded() && this.route.snapshot.queryParamMap.get('nuevo') === '1';
      const { channelId, productId, professionalId } = this.form.getRawValue();
      const preferredService = openOnEntry ? this.route.snapshot.queryParamMap.get('servicio') ?? productId : productId;
      if (!options.channels.some((channel) => channel.id === channelId)) {
        this.form.controls.channelId.setValue(options.channels.length === 1 ? options.channels[0].id : '');
      }
      if (preferredService !== productId || !options.services.some(service => service.id === productId)) {
        const fallbackService = options.services.length === 1 ? options.services[0].id : '';
        this.form.controls.productId.setValue(options.services.some(service => service.id === preferredService)
          ? preferredService : fallbackService);
      }
      if (professionalId && !options.professionals.some((professional) => professional.id === professionalId)) {
        this.form.controls.professionalId.setValue('');
      }
      this.loaded.set(true);
      if (openOnEntry) this.publishOpen.set(true);
    } catch {
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async publish(): Promise<void> {
    if (!this.canManage() || this.busy()) return;
    this.formError.set('');
    this.clearChangeFeedback();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { channelId, productId, professionalId, localStart } = this.form.getRawValue();
    const startsAt = `${localStart}:00${SCHEDULING_OFFSET}`;
    if (!(Date.parse(startsAt) > Date.now())) {
      this.formError.set('Elige una fecha y hora futuras.');
      return;
    }
    this.publishing.set(true);
    try {
      await this.api.create({
        channelId, productId, startsAt, timeZone: SCHEDULING_TIME_ZONE,
        ...(professionalId ? { professionalId } : {}),
      });
      this.form.reset({ channelId, productId, professionalId, localStart: '' });
      this.publishOpen.set(false);
      this.professionalSuccess.set('');
      this.success.set('Horario publicado. Ago ya puede ofrecerlo por WhatsApp.');
      await this.load();
      afterNextRender(() => this.agendaTitle()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
    } catch (error) {
      this.formError.set(messageFrom(error, 'No pudimos publicar el horario. Vuelve a intentarlo.'));
    } finally {
      this.publishing.set(false);
    }
  }

  async addProfessional(): Promise<void> {
    if (!this.canManage() || this.busy()) return;
    const name = this.professionalName.value.trim();
    this.professionalError.set('');
    this.professionalSuccess.set('');
    if (!name || this.professionalName.invalid) {
      this.professionalError.set('Escribe un nombre de hasta 80 caracteres.');
      return;
    }
    this.clearChangeFeedback();
    this.addingProfessional.set(true);
    try {
      const professional = await this.api.createProfessional(name);
      this.options.update((options) => ({ ...options, professionals: [...options.professionals, professional] }));
      this.form.controls.professionalId.setValue(professional.id);
      this.professionalName.reset('');
      this.professionalSuccess.set(`${professional.displayName} se agregó a la agenda.`);
    } catch (error) {
      this.professionalError.set(messageFrom(error, 'No pudimos agregar al profesional. Vuelve a intentarlo.'));
    } finally {
      this.addingProfessional.set(false);
    }
  }

  async withdraw(slot: AppointmentSlot): Promise<void> {
    if (!this.canManage() || slot.bookedAt || this.busy()) return;
    this.withdrawing.set(slot.id);
    this.clearChangeFeedback();
    try {
      const confirmed = await this.confirm.confirm({
        title: '¿Retirar este horario?',
        message: 'Ago dejará de ofrecer este horario por WhatsApp.',
        confirmLabel: 'Retirar horario',
        tone: 'danger',
      });
      if (!confirmed) return;
      await this.api.withdraw(slot.id);
      this.slots.update((slots) => slots.filter((entry) => entry.id !== slot.id));
      this.success.set('Horario retirado.');
    } catch (error) {
      this.changeError.set(messageFrom(error, 'No pudimos retirar el horario. Vuelve a intentarlo.'));
      await this.load();
    } finally {
      this.withdrawing.set(null);
    }
  }

  async openReschedule(slot: AppointmentSlot): Promise<void> {
    if (!this.canManage() || !slot.bookedAt || slot.releasedAt || this.busy()) return;
    this.clearChangeFeedback();
    this.targetSlotId.set('');
    const request = { slotId: slot.id, options: null };
    this.editor.set(request);
    try {
      const options = await this.api.rescheduleOptions(slot.id);
      if (this.editor() === request) {
        this.editor.set({ slotId: slot.id, options: options.map((option) => ({ id: option.id, label: formatSlot(option) })) });
      }
    } catch (error) {
      if (this.editor() === request) {
        this.editor.set({ ...request, error: messageFrom(error, 'No pudimos consultar los horarios disponibles. Vuelve a intentarlo.') });
      }
    }
  }

  async reschedule(slot: AppointmentSlot): Promise<void> {
    const editor = this.editor();
    if (!this.canManage() || editor?.slotId !== slot.id || this.busy()) return;
    const target = this.selectedTarget();
    if (!target) return;
    this.changingBooking.set(true);
    this.clearChangeFeedback();
    try {
      await this.api.reschedule(slot.id, target.id);
      this.editor.set(null);
      this.success.set('Cita reprogramada. El código de reserva se mantiene.');
      this.changedConversationId.set(slot.bookedConversationId);
      await this.load();
    } catch (error) {
      this.editor.set({ ...editor, error: messageFrom(error, 'No pudimos reprogramar esta cita. Vuelve a intentarlo.') });
    } finally {
      this.changingBooking.set(false);
    }
  }

  async cancelBooking(slot: AppointmentSlot): Promise<void> {
    if (!this.canManage() || !slot.bookedAt || slot.releasedAt || this.busy()) return;
    this.changingBooking.set(true);
    this.clearChangeFeedback();
    try {
      const confirmed = await this.confirm.confirm({
        title: '¿Cancelar esta cita?',
        message: 'La cita quedará cancelada y puedes publicar de nuevo ese horario.',
        confirmLabel: 'Cancelar cita',
        tone: 'danger',
      });
      if (!confirmed) return;
      await this.api.cancel(slot.id);
      this.editor.set(null);
      this.success.set('Cita cancelada.');
      this.changedConversationId.set(slot.bookedConversationId);
      await this.load();
    } catch (error) {
      this.changeError.set(messageFrom(error, 'No pudimos cancelar esta cita. Vuelve a intentarlo.'));
      await this.load();
    } finally {
      this.changingBooking.set(false);
    }
  }

  private clearChangeFeedback(): void {
    this.success.set('');
    this.changeError.set('');
    this.changedConversationId.set(null);
  }
}
