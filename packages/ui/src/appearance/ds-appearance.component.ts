import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';

const modes = {
  light: { label: 'Claro', icon: 'sun', next: 'dark' },
  dark: { label: 'Oscuro', icon: 'moon', next: 'system' },
  system: { label: 'Sistema', icon: 'monitor', next: 'light' },
} as const;

type AppearanceMode = keyof typeof modes;

@Component({
  selector: 'ds-appearance',
  imports: [DsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ds-appearance.component.html',
  styleUrl: './ds-appearance.component.scss',
  host: { '[class.is-compact]': 'compact()', '[class.is-menu-item]': 'menuItem()' },
})
export class DsAppearanceComponent {
  readonly compact = input(false);
  readonly menuItem = input(false);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly preference = signal<AppearanceMode>('system');
  protected readonly mode = computed(() => modes[this.preference()]);
  protected readonly label = computed(() =>
    `Apariencia: ${this.mode().label}. Cambiar a ${modes[this.mode().next].label.toLowerCase()}`,
  );

  constructor() {
    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view) return;

      const sync = () => {
        const value = this.document.documentElement.dataset['appearance'];
        this.preference.set(value === 'light' || value === 'dark' ? value : 'system');
      };
      sync();
      view.addEventListener('agopify:appearance-changed', sync);
      this.destroyRef.onDestroy(() => view.removeEventListener('agopify:appearance-changed', sync));
    });
  }

  protected cycle(event: MouseEvent): void {
    if (this.menuItem()) event.stopPropagation();
    const value = this.mode().next;
    this.document.defaultView?.dispatchEvent(new CustomEvent('agopify:set-appearance', { detail: value }));
  }
}
