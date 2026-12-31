import { DatePipe, NgTemplateOutlet, PercentPipe } from '@angular/common';
import { MarketingAttributionComponent } from './marketing-attribution.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsSelectComponent } from '@agopify/ui';
import {
  MarketingApiService,
  type AutomationAction,
  type AutomationConditions,
  type AutomationContent,
  type AutomationDraft,
  type AutomationFact,
  type AutomationSimulation,
  type AutomationSimulationMetrics,
  type AutomationVersion,
} from '../../core/api/marketing-api.service';

const events = {
  CUSTOMER_CREATED: 'Cliente creado', CUSTOMER_UPDATED: 'Cliente actualizado',
  PRODUCT_AVAILABLE: 'Producto disponible', CART_CREATED: 'Carrito creado',
  CART_ABANDONED: 'Carrito abandonado', CHECKOUT_STARTED: 'Checkout iniciado',
  ORDER_CREATED: 'Pedido creado', ORDER_PAID: 'Pedido pagado', PAYMENT_PENDING: 'Pago pendiente',
  ORDER_SHIPPED: 'Pedido enviado', ORDER_DELIVERED: 'Pedido entregado', ORDER_CANCELLED: 'Pedido cancelado',
  CONVERSATION_STARTED: 'Conversación iniciada', CONVERSATION_ABANDONED: 'Conversación abandonada',
  TAG_ADDED: 'Etiqueta añadida', LEAD_SCORE_UPDATED: 'Puntuación actualizada',
  SEGMENT_CHANGED: 'Cambio de segmento', SCHEDULED_DATE: 'Fecha programada', CUSTOM: 'Personalizado',
};

const actionLabels: Record<string, string> = {
  WAIT: 'Esperar', EVALUATE_CONDITION: 'Evaluar condición', SEND_TEMPLATE: 'Simular plantilla',
  BRANCH: 'Ramificar por condición', GOAL: 'Comprobar objetivo',
  SEND_MESSAGE: 'Simular mensaje', ADD_TAG: 'Añadir etiqueta', UPDATE_ATTRIBUTE: 'Actualizar atributo',
  NOTIFY_OPERATOR: 'Notificar al equipo', ASSIGN_CONVERSATION: 'Asignar conversación',
  ACTIVATE_AGO_TASK: 'Activar tarea de Ago', END: 'Finalizar',
};
type Field = { label: string; values: { label: string; value: AutomationFact }[] } | { label: string; max: number } | { label: string; pattern: RegExp };
const choices = (values: Record<string, string>) => Object.entries(values).map(([value, label]) => ({ value, label }));
const booleanValues = [{ label: 'Sí', value: true }, { label: 'No', value: false }];
const fields: Record<string, Field> = {
  tag: { label: 'Etiqueta de cliente', pattern: /^[a-z][a-z0-9_-]{0,63}$/u },
  customerTier: { label: 'Tipo de cliente', values: choices({ NEW: 'Nuevo', RETURNING: 'Recurrente', VIP: 'VIP' }) },
  orderStatus: { label: 'Estado del pedido', values: choices({ CREATED: 'Creado', PAID: 'Pagado', SHIPPED: 'Enviado', DELIVERED: 'Entregado', CANCELLED: 'Cancelado' }) },
  cartStatus: { label: 'Estado del carrito', values: choices({ ACTIVE: 'Activo', ABANDONED: 'Abandonado', CONVERTED: 'Convertido' }) },
  productAvailable: { label: 'Producto disponible', values: booleanValues },
  leadScore: { label: 'Puntuación comercial', max: 100 },
  inSegment: { label: 'Pertenece al segmento', values: booleanValues },
  hasConsent: { label: 'Consentimiento sintético', values: booleanValues },
  serviceWindowOpen: { label: 'Ventana de servicio abierta', values: booleanValues },
  interactionCount: { label: 'Interacciones', max: 1_000_000 },
  variableFlag: { label: 'Indicador del flujo', values: booleanValues },
  localMinute: { label: 'Minuto local del día', max: 1439 },
  frequencyCount: { label: 'Frecuencia', max: 1_000_000 },
  previousEventType: { label: 'Evento anterior', values: choices(events) },
};
const emptyConditions = (): AutomationConditions => ({ mode: 'ALL', rules: [] });
const emptyDraft = (): AutomationContent => ({ name: '', type: 'ORDER_CREATED', conditions: emptyConditions(), actions: [] });
const syntheticKey = /^synthetic:[a-z][a-z0-9_-]{0,63}$/u;
const customKey = /^[a-z][a-z0-9._-]{0,63}$/u;
type FactRow = { field: string; value: AutomationFact };

@Component({
  selector: 'app-marketing-automations',
  imports: [FormsModule, NgTemplateOutlet, DatePipe, PercentPipe, DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsSelectComponent, MarketingAttributionComponent],
  templateUrl: './marketing-automations.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingAutomationsComponent {
  private readonly api = inject(MarketingApiService);
  protected readonly events = choices(events);
  protected readonly actionTypes = choices(actionLabels);
  protected readonly availableFields = Object.entries(fields).map(([value, field]) => ({ value, label: field.label }));
  protected readonly fields = fields;
  protected readonly actionLabels = actionLabels;
  protected readonly operatorLabels = { EQ: 'Igual a', NEQ: 'Distinto de', GTE: 'Mayor o igual', LTE: 'Menor o igual' };
  protected readonly statuses: Record<string, string> = {
    WAITING: 'En espera', COMPLETED: 'Finalizada', CANCELLED: 'Cancelada', EXPIRED: 'Vencida',
    SIMULATED: 'Simulado', BLOCKED: 'Bloqueado', SKIPPED: 'Omitido',
    PASSED: 'Cumplida', FAILED: 'Incumplida', MISSING: 'Dato ausente',
  };
  protected readonly reasons: Record<string, string> = {
    CONSENT_REQUIRED: 'Falta consentimiento', SERVICE_WINDOW_REQUIRED: 'Ventana de servicio cerrada',
    DISPATCH_DISABLED: 'Envíos desactivados', TRIGGER_CONDITIONS_NOT_MET: 'Condiciones de entrada incumplidas',
    ACTION_CONDITIONS_NOT_MET: 'Condición del paso incumplida', FLOW_ENDED: 'Flujo finalizado',
  };
  protected readonly rows = signal<AutomationDraft[] | null>(null);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly recipes = signal<{ key: string; name: string }[]>([]);
  protected readonly current = signal<AutomationDraft | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly dirty = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly version = signal<AutomationVersion | null>(null);
  protected readonly metrics = signal<AutomationSimulationMetrics | null>(null);
  protected readonly result = signal<AutomationSimulation | null>(null);
  protected readonly history = signal<string[]>([]);
  protected draft = emptyDraft();
  protected facts: FactRow[] = [];
  protected versionNumber = 1;
  protected eventId = '';
  protected recipeKey = '';
  protected readonly hasWaiting = (evaluation: AutomationSimulation['evaluations'][number]) => evaluation.executionStatus === 'WAITING';

  constructor() { void this.load(); }

  protected async load(after?: string) {
    await this.run(async () => {
      const page = await this.api.automationDrafts(after);
      this.rows.set(after ? [...(this.rows() ?? []), ...page.items] : page.items);
      this.nextCursor.set(page.nextCursor);
      if (!after) {
        const selected = page.items.find(item => item.id === this.current()?.id);
        if (selected && !this.dirty()) this.open(selected);
        this.recipes.set((await this.api.automationRecipes()).items);
      }
    });
  }

  protected open(item?: AutomationDraft) {
    this.current.set(item);
    this.draft = item ? {
      name: item.name, type: item.type, customName: item.customName,
      conditions: structuredClone(item.conditions ?? emptyConditions()),
      actions: structuredClone(item.actions),
    } : emptyDraft();
    this.versionNumber = item?.publishedVersion ?? 1;
    this.dirty.set(false);
    this.version.set(null);
    this.metrics.set(null);
    this.error.set('');
    this.notice.set('');
  }

  protected openById(id: string) {
    if (!this.dirty()) this.open(this.rows()?.find(item => item.id === id));
  }

  protected changed() { this.dirty.set(true); }

  protected async fromRecipe() {
    await this.run(async () => this.accept(await this.api.createAutomationRecipe(this.recipeKey), 'Borrador creado.'));
  }

  protected async save() {
    const error = this.validation();
    if (error) { this.error.set(error); return; }
    const { customName, conditions, ...content } = this.draft;
    await this.run(async () => this.accept(await this.api.saveAutomation({
      ...content,
      name: content.name.trim(),
      ...(content.type === 'CUSTOM' && { customName }),
      ...(conditions?.rules.length && { conditions }),
    }, this.current()), 'Borrador guardado.'));
  }

  protected async publish() {
    const draft = this.current();
    if (!draft || this.dirty() || this.validation()) return;
    await this.run(async () => this.accept(await this.api.publishAutomation(draft), 'Versión publicada para simulación.'));
  }

  protected async readVersion() {
    const draft = this.current();
    if (!draft?.publishedVersion || !Number.isInteger(this.versionNumber) || this.versionNumber < 1 || this.versionNumber > draft.publishedVersion) return;
    await this.run(async () => {
      const snapshot = await this.api.automationVersion(draft.id, this.versionNumber);
      this.version.set(snapshot);
      this.metrics.set(null);
      this.metrics.set(await this.api.automationSimulationMetrics(draft.id, snapshot.version));
    });
  }

  protected addAction() {
    if (this.draft.actions.length >= 20) return;
    const index = this.connected() ? -1 : this.draft.actions.findIndex(step => step.type === 'END');
    this.draft.actions.splice(index < 0 ? this.draft.actions.length : index, 0, { type: 'WAIT', minutes: 1 });
    this.changed();
  }

  protected changeAction(index: number, type: string) {
    this.draft.actions[index] = type === 'WAIT' ? { type, minutes: 1 }
      : type === 'BRANCH' ? { type, onTrue: index + 1 < this.draft.actions.length ? index + 2 : 0, onFalse: 0,
          conditions: { mode: 'ALL', rules: [{ field: 'hasConsent', operator: 'EQ', value: true }] } }
      : type === 'GOAL' ? { type, goalName: '', conditions: { mode: 'ALL', rules: [{ field: 'orderStatus', operator: 'EQ', value: 'PAID' }] } }
      : type === 'EVALUATE_CONDITION' ? { type, conditions: { mode: 'ALL', rules: [{ field: 'hasConsent', operator: 'EQ', value: true }] } }
      : type === 'END' ? { type }
      : type === 'UPDATE_ATTRIBUTE' ? { type, targetKey: 'variableFlag', value: true }
      : { type, targetKey: 'synthetic:demo' };
    this.changed();
  }

  protected move(index: number, offset: number) {
    const steps = this.draft.actions;
    const next = index + offset;
    if (this.connected() || next < 0 || next >= steps.length || steps[index].type === 'END' || steps[next].type === 'END') return;
    [steps[index], steps[next]] = [steps[next], steps[index]];
    this.changed();
  }

  protected connected() {
    return this.draft.actions.some(step => step.type === 'BRANCH' || step.next !== undefined);
  }

  protected referenced(position: number) {
    return this.draft.actions.some(step => [step.next, step.onTrue, step.onFalse].includes(position));
  }

  protected destinationLabel(position: number) {
    return position === 0 ? 'Finalizar ejecución' : `Paso ${position}`;
  }

  protected removeAction(index: number) {
    if (this.referenced(index + 1)) return;
    this.draft.actions.splice(index, 1);
    for (const step of this.draft.actions) {
      for (const port of ['next', 'onTrue', 'onFalse'] as const) {
        const destination = step[port];
        if (destination !== undefined && destination > index + 1) step[port] = destination - 1;
      }
    }
    this.changed();
  }

  protected setField(row: FactRow, field: string) {
    const definition = fields[field];
    row.field = field;
    row.value = 'values' in definition ? definition.values[0].value : 'pattern' in definition ? '' : 0;
  }

  protected factLabel(field: string, value: AutomationFact) {
    const definition = fields[field];
    return definition && 'values' in definition
      ? definition.values.find(choice => choice.value === value)?.label ?? value
      : value;
  }

  protected changeRule(rule: AutomationConditions['rules'][number], field: string) {
    this.setField(rule, field);
    rule.operator = 'EQ';
    this.changed();
  }

  protected async simulate() {
    const draft = this.current();
    if (!draft?.publishedVersion) return;
    if (new Set(this.facts.map(row => row.field)).size !== this.facts.length ||
        this.facts.some(row => !this.validFact(row))) {
      this.error.set('Revisa los datos de prueba. Usa cada campo una sola vez.');
      return;
    }
    await this.run(async () => {
      const active = await this.api.automationVersion(draft.id, draft.publishedVersion!);
      const result = await this.api.simulateAutomation({
        type: active.type, ...(active.type === 'CUSTOM' && { customName: active.customName }),
        eventId: crypto.randomUUID(), subjectKey: 'synthetic:console-test', occurredAt: new Date().toISOString(),
        facts: Object.fromEntries(this.facts.map(row => [row.field, row.value])),
      });
      this.show(result);
    });
  }

  protected async readSimulation(action?: 'resume' | 'cancel') {
    const id = this.eventId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id)) {
      this.error.set('Introduce un identificador de simulación válido.');
      return;
    }
    await this.run(async () => this.show(await this.api.automationSimulation(id, action)));
  }

  private show(result: AutomationSimulation) {
    this.metrics.set(null);
    const id = result.event.eventId;
    this.eventId = id;
    this.result.set(result);
    this.history.update(ids => [id, ...ids.filter(previous => previous !== id)].slice(0, 10));
  }

  private accept(draft: AutomationDraft, notice: string) {
    this.rows.update(rows => [draft, ...(rows ?? []).filter(row => row.id !== draft.id)]);
    this.open(draft);
    this.notice.set(notice);
  }

  private async run(operation: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try { await operation(); }
    catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      this.error.set(status === 409 ? 'Otro cambio actualizó el borrador. Conservamos tus ediciones. Recarga la lista para consultar la revisión vigente.'
        : status === 403 ? 'Necesitas permisos de administración y un plan con Marketing.'
        : status === 400 ? 'Revisa el disparador, las condiciones o los datos de prueba.'
        : 'No pudimos completar la operación. Inténtalo de nuevo.');
    } finally { this.busy.set(false); }
  }

  private validFact(row: FactRow) {
    const field = fields[row.field];
    if (field && 'pattern' in field) return typeof row.value === 'string' && field.pattern.test(row.value);
    return !!field && ('values' in field
      ? field.values.some(({ value }) => value === row.value)
      : typeof row.value === 'number' && Number.isInteger(row.value) && row.value >= 0 && row.value <= field.max);
  }

  private validation() {
    const { name, type, customName, conditions, actions } = this.draft;
    if (!name.trim() || name.trim().length > 100) return 'Introduce un nombre de hasta 100 caracteres.';
    if (type === 'CUSTOM' && !customKey.test(customName ?? '')) return 'Introduce una clave de evento válida, por ejemplo demo.reposicion.';
    if (conditions?.rules.some(rule => !this.validFact(rule))) return 'Revisa las condiciones de entrada.';
    const connected = this.connected();
    const reachable = new Set([1]);
    for (const [index, step] of actions.entries()) {
      const position = index + 1;
      if (connected && !reachable.has(position)) return `El paso ${position} no tiene una conexión desde el disparador.`;
      const invalid = step.type === 'END' ? !connected && index !== actions.length - 1
        : step.type === 'WAIT' ? !Number.isInteger(step.minutes) || step.minutes! < 1 || step.minutes! > 1440
        : ['EVALUATE_CONDITION', 'BRANCH', 'GOAL'].includes(step.type)
          ? !step.conditions?.rules.length || step.conditions.rules.some(rule => !this.validFact(rule)) ||
            (step.type === 'GOAL' && !step.goalName?.trim())
        : step.type === 'UPDATE_ATTRIBUTE' ? !this.validFact({ field: step.targetKey ?? '', value: step.value ?? '' })
        : !syntheticKey.test(step.targetKey ?? '');
      if (invalid) return `Revisa la configuración del paso ${position}.`;
      if (connected) {
        const destinations = step.type === 'BRANCH' ? [step.onTrue, step.onFalse]
          : step.type === 'END' ? [] : [step.next ?? (position < actions.length ? position + 1 : 0)];
        for (const destination of destinations) {
          if (destination === 0) continue;
          if (destination === undefined || !Number.isInteger(destination) || destination <= position || destination > actions.length)
            return `Conecta las salidas del paso ${position} a pasos posteriores o a la finalización.`;
          reachable.add(destination);
        }
      }
    }
    return '';
  }
}
