import { Directive, ElementRef, inject, output, signal } from '@angular/core';

interface ColumnPreview {
  label: string;
  left: number;
  top: number;
  width: number;
}

@Directive({
  selector: '[appCatalogColumnDrag]',
  exportAs: 'catalogColumnDrag',
  host: {
    'data-reorder-list': '',
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'release($event)',
    '(lostpointercapture)': 'cancel()',
    '(keydown)': 'onKeydown($event)',
  },
})
export class CatalogColumnDragDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private pending?: { id: number; row: HTMLElement; x: number; y: number; bounds: DOMRect };
  private moved = false;
  readonly preview = signal<ColumnPreview | null>(null);
  readonly source = signal<string | null>(null);
  readonly target = signal<string | null>(null);
  readonly columnMove = output<{ source: string; target: string }>();

  private rowAt(element: EventTarget | null): HTMLElement | null {
    let row = (element as Element | null)?.closest<HTMLElement>('[data-catalog-column]');
    while (row && this.host.contains(row)) {
      if (row.closest('[data-reorder-list]') === this.host) return row;
      row = row.parentElement?.closest<HTMLElement>('[data-catalog-column]');
    }
    return null;
  }

  start(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary) return;
    const origin = event.target as Element;
    if (origin.closest('[data-reorder-list]') !== this.host) return;
    if (this.host.hasAttribute('data-handle-only') && !origin.closest('.console-catalog-view__grip')) return;
    const row = this.rowAt(event.target);
    if (!row) return;
    const target = (event.target as Element).closest('button') ?? row;
    target.setPointerCapture(event.pointerId);
    this.moved = false;
    this.pending = { id: event.pointerId, row, x: event.clientX, y: event.clientY, bounds: row.getBoundingClientRect() };
  }

  move(event: PointerEvent): void {
    const pending = this.pending;
    if (!pending || event.pointerId !== pending.id) return;
    const dx = event.clientX - pending.x;
    const dy = event.clientY - pending.y;
    if (!this.moved && Math.hypot(dx, dy) < 5) return;
    this.moved = true;
    this.source.set(pending.row.dataset['catalogColumn'] ?? null);
    this.target.set(this.rowAt(this.host.ownerDocument.elementFromPoint(event.clientX, event.clientY))?.dataset['catalogColumn'] ?? null);
    this.preview.set({
      label: pending.row.dataset['columnLabel'] ?? '',
      left: pending.bounds.left + dx,
      top: pending.bounds.top + dy,
      width: pending.bounds.width,
    });
  }

  release(event: PointerEvent): void {
    if (event.pointerId !== this.pending?.id) return;
    if (this.moved) this.move(event);
    const source = this.source();
    const target = this.target();
    this.cancel();
    if (source && target && source !== target) this.columnMove.emit({ source, target });
  }

  cancel(): void {
    this.pending = undefined;
    this.preview.set(null);
    this.source.set(null);
    this.target.set(null);
  }

  canToggle(event: MouseEvent): boolean {
    return !this.moved || event.detail === 0;
  }

  onKeydown(event: KeyboardEvent): void {
    if (!(event.target as Element).closest('.console-catalog-view__grip')) return;
    if ((event.target as Element).closest('[data-reorder-list]') !== this.host) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const row = this.rowAt(event.target);
    const adjacent = event.key === 'ArrowUp' ? row?.previousElementSibling : row?.nextElementSibling;
    const source = row?.dataset['catalogColumn'];
    const target = (adjacent as HTMLElement | null)?.dataset['catalogColumn'];
    event.preventDefault();
    if (source && target) this.columnMove.emit({ source, target });
  }
}
