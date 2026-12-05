import { ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, inject, input, output } from '@angular/core';

import { DsIconComponent } from '../icon/ds-icon.component';

@Component({
  selector: 'ds-quantity',
  imports: [DsIconComponent],
  templateUrl: './ds-quantity.component.html',
  styleUrl: './ds-quantity.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tw:block tw:w-full tw:min-w-0' },
})
export class DsQuantityComponent {
  readonly decreaseLabel = input('Disminuir valor');
  readonly increaseLabel = input('Aumentar valor');
  readonly canDecrease = input(true);
  readonly disabled = input(false);
  readonly customStep = input(false);
  readonly decimalText = input(false);
  readonly stepChange = output<-1 | 1>();
  readonly stepped = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected step(direction: -1 | 1): void {
    const field = this.host.nativeElement.querySelector<HTMLInputElement>('input');
    if (!field || field.matches(':disabled') || field.readOnly || this.disabled()) return;
    if (this.customStep()) {
      this.stepChange.emit(direction);
      return;
    }
    const numeric = this.decimalText() ? this.decimalField(field) : field;
    if (numeric !== field && field.value.trim() && !numeric.value) return;
    if (numeric.type !== 'number' || numeric.step === 'any' || numeric.validity.badInput) return;
    const previous = numeric.value;
    if (direction > 0) numeric.stepUp();
    else numeric.stepDown();
    if (numeric.value === previous || !numeric.value) return;
    if (numeric !== field) field.value = numeric.value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    this.stepped.emit();
  }

  private decimalField(field: HTMLInputElement): HTMLInputElement {
    const numeric = field.ownerDocument.createElement('input');
    numeric.type = 'number';
    numeric.min = '0';
    numeric.step = '0.01';
    numeric.value = field.value.trim().replace(',', '.');
    return numeric;
  }
}
