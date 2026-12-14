import {
  Directive,
  ElementRef,
  HostListener,
  OnDestroy,
  inject,
  input,
} from '@angular/core';

/** Console hints for navigation and contextual controls. */
@Directive({
  selector: '[consoleRailTooltip]',
  exportAs: 'consoleRailTooltip',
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
  readonly consoleRailTooltipContext = input(false);

  private tip: HTMLElement | null = null;
  private layoutObserver: ResizeObserver | null = null;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly delayMs = 100;

  @HostListener('pointerenter')
  onEnter(): void {
    if (!this.consoleRailTooltipWhen()) return;
    this.clearTimer();
    this.showTimer = setTimeout(() => this.show(), this.delayMs);
  }

  @HostListener('pointerleave')
  onPointerLeave(): void {
    this.clearTimer();
    if (this.consoleRailTooltipContext() && this.tip) {
      this.showTimer = setTimeout(() => this.hide(), this.delayMs * 2);
    } else {
      this.hide();
    }
  }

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

  @HostListener('click')
  onContextClick(): void {
    if (this.consoleRailTooltipContext()) this.show();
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
    this.clearTimer();
    const label = this.consoleRailTooltip().trim();
    if (!this.consoleRailTooltipWhen() || !label) return;
    this.hide();
    document.querySelectorAll('[data-console-rail-tooltip]').forEach((node) => node.remove());

    const tip = document.createElement('div');
    tip.className = 'console-rail-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('data-console-rail-tooltip', '');
    if (this.consoleRailTooltipContext()) {
      tip.classList.add('console-rail-tooltip--context');
      tip.setAttribute('aria-hidden', 'true');
      tip.addEventListener('pointerenter', () => this.clearTimer());
      tip.addEventListener('pointerleave', () => this.onLeave());
    }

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
    const context = this.consoleRailTooltipContext();
    const updateLayout = () => {
      if (context) {
        const lineHeight = Number.parseFloat(window.getComputedStyle(text).lineHeight);
        tip.classList.toggle('console-rail-tooltip--multiline', text.getBoundingClientRect().height > lineHeight + 0.5);
      }
      this.position(tip, rail);
    };
    updateLayout();
    if ((rail || context) && typeof ResizeObserver !== 'undefined') {
      this.layoutObserver = new ResizeObserver(updateLayout);
      if (rail) this.layoutObserver.observe(rail);
      if (context) this.layoutObserver.observe(text);
    }
  }

  private position(tip: HTMLElement, rail: Element | null): void {
    if (!tip.isConnected) return;
    const rect = this.host.nativeElement.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    if (this.consoleRailTooltipContext()) {
      const gap = 8;
      const left = Math.min(Math.max(gap, rect.left + (rect.width - tipRect.width) / 2), window.innerWidth - tipRect.width - gap);
      const above = rect.top - tipRect.height - gap;
      const top = above >= gap ? above : Math.min(rect.bottom + gap, window.innerHeight - tipRect.height - gap);
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.max(gap, Math.round(top))}px`;
      return;
    }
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
    this.layoutObserver?.disconnect();
    this.layoutObserver = null;
    this.tip?.remove();
    this.tip = null;
  }
}
