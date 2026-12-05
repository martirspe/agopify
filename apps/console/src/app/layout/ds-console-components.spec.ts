import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { afterEach, describe, expect, it } from 'vitest';
import { DsCheckboxComponent, DsDisclosureComponent, DsFormSectionComponent, DsQuantityComponent, DsSaveBarComponent } from '@agopify/ui';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

@Component({
  imports: [ConsoleRailTooltipDirective],
  template: `
    <button type="button" consoleRailTooltip="Mide el producto empacado."
      [consoleRailTooltipContext]="true" aria-describedby="shipping-help">Ayuda</button>
    <span id="shipping-help">Mide el producto empacado.</span>
  `,
})
class ContextTooltipHost {}

@Component({
  imports: [ReactiveFormsModule, DsQuantityComponent],
  template: `
    <ds-quantity><input type="number" min="0.1" max="0.3" step="0.1" [formControl]="quantity" /></ds-quantity>
    <ds-quantity [decimalText]="true"><input type="text" [formControl]="amount" /></ds-quantity>
  `,
})
class QuantityHost {
  readonly quantity = new FormControl(0.2, { nonNullable: true });
  readonly amount = new FormControl('2,99', { nonNullable: true });
}

@Component({
  imports: [ReactiveFormsModule, DsCheckboxComponent, DsDisclosureComponent, DsFormSectionComponent, DsSaveBarComponent],
  template: `<form [formGroup]="form" (ngSubmit)="submissions = submissions + 1">
    <ds-form-section title="Entrega" icon="truck"><ds-checkbox variant="inline" [appearance]="appearance()" description="Disponible para tus clientes"><input type="checkbox" formControlName="enabled" />Activar entrega</ds-checkbox></ds-form-section>
    <ds-disclosure title="¿Cómo funciona?">Contenido de ayuda</ds-disclosure>
    <ds-save-bar [pending]="form.dirty" [busy]="busy()" label="Guardar entrega" />
  </form>`,
})
class ComponentsHost {
  readonly form = new FormGroup({ enabled: new FormControl(false, { nonNullable: true }) });
  readonly busy = signal(false);
  readonly appearance = signal<'switch' | 'checkbox'>('switch');
  submissions = 0;
}

@Component({
  imports: [ReactiveFormsModule, DsSaveBarComponent],
  template: `<form id="external-save-form" [formGroup]="form" (ngSubmit)="submissions = submissions + 1"><input formControlName="name" /></form>
    <form id="unrelated-save-form" (submit)="$event.preventDefault(); unrelatedSubmissions = unrelatedSubmissions + 1"></form>
    <ds-save-bar formId="external-save-form" [pending]="true" [busy]="busy()" label="Guardar nombre" />`,
})
class ExternalSaveHost {
  readonly form = new FormGroup({ name: new FormControl('Nombre', { nonNullable: true }) });
  readonly busy = signal(false);
  submissions = 0;
  unrelatedSubmissions = 0;
}

@Component({
  imports: [ReactiveFormsModule],
  template: `<form [formGroup]="form"><fieldset [disabled]="disabled()"><label for="native-checkbox">Activar avisos</label><input id="native-checkbox" type="checkbox" formControlName="enabled" /></fieldset></form>`,
})
class NativeCheckboxHost {
  readonly form = new FormGroup({ enabled: new FormControl(false, { nonNullable: true }) });
  readonly disabled = signal(false);
}

async function setup(appearance: 'switch' | 'checkbox' = 'switch') {
  TestBed.configureTestingModule({ imports: [ComponentsHost] });
  const fixture = TestBed.createComponent(ComponentsHost);
  fixture.componentInstance.appearance.set(appearance);
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  return { fixture, host: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
}
afterEach(() => TestBed.resetTestingModule());

describe('shared console controls', () => {
  it('opens contextual help on focus and click and dismisses it with Escape', () => {
    const fixture = TestBed.createComponent(ContextTooltipHost);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const tip = () => document.querySelector('.console-rail-tooltip--context');

    button.focus();
    expect(tip()?.textContent).toBe('Mide el producto empacado.');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tip()).toBeNull();
    button.click();
    expect(tip()).not.toBeNull();
    fixture.destroy();
    expect(tip()).toBeNull();
  });
  it('steps native quantities within bounds and preserves decimal text forms', () => {
    const fixture = TestBed.createComponent(QuantityHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const controls = (fixture.nativeElement as HTMLElement).querySelectorAll('ds-quantity');
    const increase = controls[0].querySelectorAll('button')[1];
    increase.click();
    increase.click();
    expect(host.quantity.value).toBe(0.3);
    expect(host.quantity.dirty).toBe(true);
    host.quantity.disable();
    controls[0].querySelector('button')!.click();
    expect(host.quantity.value).toBe(0.3);
    controls[1].querySelectorAll('button')[1].click();
    expect(host.amount.value).toBe('3');
  });
  it('preserves label activation, dirty and touched state on standalone native checkboxes', async () => {
    TestBed.configureTestingModule({ imports: [NativeCheckboxHost] });
    const fixture = TestBed.createComponent(NativeCheckboxHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;
    const checkbox = element.querySelector('input')!;
    element.querySelector('label')!.click();
    expect(checkbox.checked).toBe(true);
    expect(host.form.controls.enabled.value).toBe(true);
    expect(host.form.dirty).toBe(true);
    checkbox.focus();
    checkbox.blur();
    expect(host.form.touched).toBe(true);
  });

  it('keeps mixed state and disabled fieldsets native after checkbox appearance changes', async () => {
    TestBed.configureTestingModule({ imports: [NativeCheckboxHost] });
    const fixture = TestBed.createComponent(NativeCheckboxHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const checkbox = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    checkbox.indeterminate = true;
    checkbox.click();
    expect(checkbox.indeterminate).toBe(false);
    expect(host.form.controls.enabled.value).toBe(true);
    host.disabled.set(true);
    fixture.detectChanges();
    expect(checkbox.matches(':disabled')).toBe(true);
    checkbox.click();
    expect(host.form.controls.enabled.value).toBe(true);
  });

  it('associates an external save bar with exactly one native form and retains busy blocking', async () => {
    TestBed.configureTestingModule({ imports: [ExternalSaveHost] });
    const fixture = TestBed.createComponent(ExternalSaveHost);
    fixture.detectChanges();
    const host = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;
    const save = element.querySelector('ds-save-bar button') as HTMLButtonElement;
    const bar = element.querySelector('ds-save-bar > ds-action-bar.ds-action-bar--capsule');
    expect(bar?.getAttribute('aria-busy')).toBe('false');
    expect(save.form?.id).toBe('external-save-form');
    expect(element.querySelector('[role="region"]')?.getAttribute('aria-label')).toBe('Guardar nombre');
    save.click();
    expect(host.submissions).toBe(1);
    expect(host.unrelatedSubmissions).toBe(0);
    host.busy.set(true);
    fixture.detectChanges();
    expect(bar?.getAttribute('aria-busy')).toBe('true');
    save.click();
    expect(host.submissions).toBe(1);
  });

  it.each(['switch', 'checkbox'] as const)('preserves label activation and form state in %s appearance', async (appearance) => {
    const { fixture, host, element } = await setup(appearance);
    const checkbox = element.querySelector('input')!;
    const label = checkbox.labels?.[0];
    expect(label?.textContent).toContain('Activar entrega');
    expect(label?.classList.contains('ds-checkbox-label--box')).toBe(appearance === 'checkbox');
    label?.click(); fixture.detectChanges();
    expect(host.form.controls.enabled.value).toBe(true);
    expect(host.form.dirty).toBe(true);
    host.form.controls.enabled.disable(); fixture.detectChanges();
    checkbox.click(); expect(host.form.controls.enabled.value).toBe(true);
    expect(checkbox.disabled).toBe(true);
  });

  it.each(['switch', 'checkbox'] as const)('preserves mixed state in %s appearance', async (appearance) => {
    const { element, host } = await setup(appearance);
    const checkbox = element.querySelector('input')!;
    checkbox.indeterminate = true;
    checkbox.click();
    expect(checkbox.indeterminate).toBe(false);
    expect(host.form.controls.enabled.value).toBe(true);
  });

  it('submits from the shared action bar and blocks a busy or pristine form', async () => {
    const { fixture, element, host } = await setup();
    const save = element.querySelector('ds-save-bar button') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    element.querySelector('input')!.click(); fixture.detectChanges();
    save.click(); expect(host.submissions).toBe(1);
    host.busy.set(true); fixture.detectChanges();
    expect(save.disabled).toBe(true);
    save.click(); expect(host.submissions).toBe(1);
    expect(element.querySelector('[role="status"]')?.textContent).toContain('Guardando');
  });

  it('uses a native disclosure whose summary opens and closes the content', async () => {
    const { element } = await setup();
    const details = element.querySelector('details')!;
    const summary = element.querySelector('summary')!;
    expect(details.open).toBe(false);
    summary.click(); expect(details.open).toBe(true);
    summary.click(); expect(details.open).toBe(false);
  });
});
