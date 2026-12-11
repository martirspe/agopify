import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';

/** Projected menu actions retain their real links and native button behavior. */
@Component({
  selector: 'ds-menu',
  standalone: true,
  templateUrl: './ds-menu.component.html',
  styleUrl: './ds-menu.component.scss',
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ds-menu-host',
    '[attr.data-tone]': 'tone()',
    '[attr.data-variant]': 'variant()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsMenuComponent {
  readonly label = input.required<string>();
  readonly menuId = input.required<string>();
  readonly tone = input<'surface' | 'navigation'>('surface');
  readonly mode = input<'menu' | 'panel'>('menu');
  readonly variant = input<'plain' | 'button' | 'field' | 'icon'>('plain');
  readonly align = input<'start' | 'end'>('start');
  readonly matchTrigger = input(false);
  readonly focusOnPointerOpen = input(true);
  readonly disabled = input(false);
  readonly open = signal(false);
  readonly opened = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const win = this.host.nativeElement.ownerDocument.defaultView;
      if (!win) return;
      const resize = () => this.close(false);
      const scroll = (event: Event) => { if (this.open() && !this.panel()?.contains(event.target as Node)) this.close(false); };
      const panel = this.panel();
      const observer = panel && this.mode() === 'panel' && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => { if (this.open()) this.positionPanel(); })
        : undefined;
      if (panel) observer?.observe(panel);
      win.addEventListener('resize', resize); win.addEventListener('scroll', scroll, true);
      destroy.onDestroy(() => {
        observer?.disconnect();
        win.removeEventListener('resize', resize);
        win.removeEventListener('scroll', scroll, true);
        this.close(false);
      });
    });
  }

  private trigger() { return this.host.nativeElement.querySelector<HTMLButtonElement>('.ds-menu-trigger'); }
  private panel() { return this.host.nativeElement.querySelector<HTMLElement>('.ds-menu-panel'); }
  private actions() { return Array.from(this.panel()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).filter(e => !e.matches(':disabled') && e.getClientRects().length > 0); }
  private controls() { return Array.from(this.panel()?.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]') ?? []).filter(e => !e.matches(':disabled') && e.getClientRects().length > 0); }

  toggle(event?: MouseEvent) {
    if (this.open()) this.close();
    else this.show(false, !event?.detail || this.focusOnPointerOpen());
  }

  show(last = false, focusControls = true) {
    if (this.open() || this.disabled()) return;
    const panel = this.panel();
    const trigger = this.trigger();
    if (!panel || !trigger || trigger.matches(':disabled') || typeof panel.showPopover !== 'function') return;
    panel.showPopover();
    this.open.set(true);
    this.opened.emit();
    this.positionPanel();
    if (!focusControls) return;
    const targets = this.mode() === 'panel' ? this.controls() : this.actions();
    (last ? targets.at(-1) : targets[0])?.focus({ preventScroll: true });
  }

  private positionPanel() {
    const panel = this.panel();
    const trigger = this.trigger();
    const win = this.host.nativeElement.ownerDocument.defaultView;
    if (!panel || !trigger || !win) return;
    // Positioning is measured; visual decisions remain in semantic CSS tokens.
    const gap = parseFloat(win.getComputedStyle(panel).paddingLeft) || 8;
    const rect = trigger.getBoundingClientRect();
    panel.style.width = this.matchTrigger() ? `${Math.min(rect.width, win.innerWidth - 2 * gap)}px` : "";
    const bounds = panel.getBoundingClientRect();
    const left = this.align() === 'end' ? rect.right - bounds.width : rect.left;
    panel.style.left = `${Math.max(gap, Math.min(left, win.innerWidth - bounds.width - gap))}px`;
    // Header/surface menus open below; bottom-rail navigation prefers above.
    const below = rect.bottom + gap;
    const above = rect.top - bounds.height - gap;
    const fitsBelow = below + bounds.height <= win.innerHeight - gap;
    const fitsAbove = above >= gap;
    const preferBelow = this.tone() !== 'navigation' || this.mode() === 'panel';
    const top = preferBelow
      ? fitsBelow
        ? below
        : fitsAbove
          ? above
          : below
      : fitsAbove
        ? above
        : fitsBelow
          ? below
          : above;
    panel.style.top = `${Math.max(gap, Math.min(top, win.innerHeight - bounds.height - gap))}px`;
  }

  close(restore = true) {
    const panel = this.panel();
    if (panel?.matches(':popover-open')) panel.hidePopover();
    this.open.set(false);
    if (restore) this.trigger()?.focus({ preventScroll: true });
  }

  onToggle(event: Event) { this.open.set((event as ToggleEvent).newState === 'open'); }

  onTriggerKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); this.show(event.key === 'ArrowUp');
    }
  }

  onAction(event: MouseEvent) {
    if (this.mode() === 'menu' && (event.target as Element).closest('[role="menuitem"]')) this.close();
  }

  onPanelFocusOut(event: FocusEvent) {
    if (this.mode() !== 'panel' || !this.open()) return;
    const target = event.relatedTarget as Node | null;
    // Reordering a focused row can briefly leave no focus target. Native light dismissal still handles outside clicks.
    if (target && !this.panel()?.contains(target) && !this.trigger()?.contains(target)) this.close(false);
  }

  onMenuKey(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.close(); return; }
    if (this.mode() === 'panel') return;
    if (event.key === 'Tab') { this.close(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const actions = this.actions();
    if (!actions.length) return;
    const index = actions.indexOf(this.host.nativeElement.ownerDocument.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? actions.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + actions.length) % actions.length;
    actions[next]?.focus();
  }
}
