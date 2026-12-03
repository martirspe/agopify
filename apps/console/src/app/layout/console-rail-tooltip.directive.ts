import {
  Directive,
  ElementRef,
  HostListener,
  OnDestroy,
  inject,
  input,
} from '@angular/core';

/** Labels and optional keyboard shortcuts for sidebar controls. */
@Directive({
  selector: '[consoleRailTooltip]',
  standalone: true,
})
export class ConsoleRailTooltipDirective implements OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Visible label. */
  readonly consoleRailTooltip = input.required<string>();
  /** Comma-separated shortcut keys, e.g. `CTRL,B`. */
  readonly consoleRailTooltipKeys = input<string>('');
  /** When false, native behavior stays quiet (expanded labels visible). */
  readonly consoleRailTooltipWhen = input(true);

  private tip: HTMLElement | null = null;
  private railObserver: ResizeObserver | null = null;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly delayMs = 100;

  @HostListener('pointerenter')
  onEnter(): void {
    if (!this.consoleRailTooltipWhen()) return;
    this.clearTimer();
    this.showTimer = setTimeout(() => this.show(), this.delayMs);
  }

  @HostListener('pointerleave')
  @HostListener('pointerdown')
  @HostListener('keydown.escape')
  @HostListener('blur')
  onLeave(): void {
    this.clearTimer();
    this.hide();
  }

  @HostListener('focus')
  onFocus(): void {
    if (!this.consoleRailTooltipWhen()) return;
    this.show();
  }

  ngOnDestroy(): void {
    this.clearTimer();
    this.hide();
  }

  private clearTimer(): void {
    if (this.showTimer) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

  private show(): void {
    const label = this.consoleRailTooltip().trim();
    if (!this.consoleRailTooltipWhen() || !label) return;
    this.hide();
    document.querySelectorAll('[data-console-rail-tooltip]').forEach((node) => node.remove());

    const tip = document.createElement('div');
    tip.className = 'console-rail-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('data-console-rail-tooltip', '');

    const text = document.createElement('span');
    text.className = 'console-rail-tooltip__label';
    text.textContent = label;
    tip.appendChild(text);

    const keys = this.consoleRailTooltipKeys()
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length) {
      const row = document.createElement('span');
      row.className = 'console-rail-tooltip__keys';
      for (const key of keys) {
        const kbd = document.createElement('kbd');
        kbd.className = 'console-rail-tooltip__key';
        kbd.textContent = key;
        row.appendChild(kbd);
      }
      tip.appendChild(row);
    }

    document.body.appendChild(tip);
    this.tip = tip;
    const rail = this.host.nativeElement.closest('#console-navigation');
    this.position(tip, rail);
    if (rail && typeof ResizeObserver !== 'undefined') {
      this.railObserver = new ResizeObserver(() => this.position(tip, rail));
      this.railObserver.observe(rail);
    }
  }

  private position(tip: HTMLElement, rail: Element | null): void {
    if (!tip.isConnected) return;
    const rect = this.host.nativeElement.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const railRect = rail?.getBoundingClientRect();
    const gap = 6;
    let left = Math.max(rect.right, railRect?.right ?? rect.right) + gap;
    let top = rect.top + (rect.height - tipRect.height) / 2;

    const maxLeft = window.innerWidth - tipRect.width - 8;
    if (left > maxLeft) {
      left = Math.max(8, Math.min(rect.left, railRect?.left ?? rect.left) - tipRect.width - gap);
    }
    top = Math.min(Math.max(8, top), window.innerHeight - tipRect.height - 8);

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  private hide(): void {
    this.railObserver?.disconnect();
    this.railObserver = null;
    this.tip?.remove();
    this.tip = null;
  }
}
