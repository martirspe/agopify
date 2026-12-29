import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { DsSelectComponent } from '@agopify/ui';
import type { AttributionModel } from '../../core/api/marketing-api.service';

@Component({
  selector: 'app-attribution-filters',
  imports: [DsSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tw:flex tw:flex-wrap tw:gap-2">
      <label class="tw:grid tw:gap-1 tw:text-body">Modelo
        <ds-select><select #selection class="tw:console-field" [disabled]="busy()" [value]="attributionModel()"
          (change)="attributionModel.set($any(selection.value))">
          <option value="DIRECT">Directa</option>
          <option value="FIRST_TOUCH">Primer contacto</option>
          <option value="LAST_TOUCH">Último contacto</option>
        </select></ds-select>
      </label>
      @if (attributionModel() !== 'DIRECT') {
        <label class="tw:grid tw:gap-1 tw:text-body">Ventana antes del pedido
          <ds-select><select #windowInput class="tw:console-field" [disabled]="busy()" (change)="windowDays.set(+windowInput.value)">
            @for (days of [1, 2, 3, 4, 5, 6, 7]; track days) {
              <option [value]="days" [selected]="days === windowDays()">{{ days }} d</option>
            }
          </select></ds-select>
        </label>
      }
    </div>
  `,
})
export class AttributionFiltersComponent {
  readonly busy = input(false);
  readonly attributionModel = model<AttributionModel>('DIRECT');
  readonly windowDays = model(7);
}
