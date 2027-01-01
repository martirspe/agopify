import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { DsIconComponent } from '@agopify/ui';
import { CartService, MAX_QUANTITY, type CartLine } from '../core/cart.service';
import { MoneyPipe } from '../core/money.pipe';
import { StoreApiService } from '../core/store-api.service';

@Component({
  selector: 'store-cart-preview',
  imports: [RouterLink, MoneyPipe, DsIconComponent],
  templateUrl: './cart-preview.component.html',
  styleUrl: './cart-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(pointerenter)': 'enter($event)',
    '(pointerleave)': 'leave($event)',
    '(focusout)': 'focusLeft($event)',
    '(window:resize)': 'reposition()',
    '(window:scroll)': 'reposition()',
  },
})
export class CartPreviewComponent {
  readonly label = input('Mi carrito');
  readonly emptyText = input('Tu carrito está vacío.');
  readonly maxQuantity = input(MAX_QUANTITY);
  readonly editable = input(true);
  readonly cart = inject(CartService);
  readonly pending = signal<string | null>(null);
  readonly feedback = signal('');
  private readonly api = inject(StoreApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private closeTimer?: ReturnType<typeof setTimeout>;
  private hovering = false;

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) this.close();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.closeTimer));
  }

  enter(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(this.closeTimer);
    const panel = this.panel()!.nativeElement;
    if (panel.matches(':popover-open')) return;
    this.hovering = true;
    panel.showPopover();
  }

  leave(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !this.hovering) return;
    // Allow the pointer to cross the gap between the header and the panel.
    this.closeTimer = setTimeout(() => this.close(), 150);
  }

  activate(event: MouseEvent): void {
    if (!this.hovering || !this.panel()?.nativeElement.matches(':popover-open')) return;
    // First click pins an already visible preview. Subsequent clicks toggle it natively.
    event.preventDefault();
    this.pin();
  }

  pin(): void {
    clearTimeout(this.closeTimer);
    this.hovering = false;
  }

  focusLeft(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && !this.host.nativeElement.contains(event.relatedTarget)) this.close();
  }

  close(): void {
    this.pin();
    this.feedback.set('');
    this.panel()?.nativeElement.hidePopover();
  }

  async change(line: CartLine, delta: -1 | 1): Promise<void> {
    if (this.pending() || !this.editable() || (delta < 0 && line.quantity <= 1)) return;
    this.pending.set(line.key);
    this.feedback.set('');
    try {
      let limit = this.maxQuantity();
      if (delta > 0) {
        const product = await this.api.product(line.handle);
        const variant = product?.variants.find((item) => item.id === line.variantId);
        if (!product?.isAvailable || (line.variantId && !variant?.isAvailable)) {
          this.feedback.set('Este producto ya no está disponible.');
          return;
        }
        limit = Math.min(limit, variant?.stockLeft ?? product.stockLeft ?? limit);
        if (line.quantity >= limit) {
          this.feedback.set('Has alcanzado el máximo disponible para este producto.');
          return;
        }
      }
      if (this.editable()) await this.cart.changeQuantity(line.key, delta, limit);
    } catch {
      this.feedback.set('No pudimos actualizar la cantidad. Inténtalo de nuevo.');
    } finally {
      this.pending.set(null);
    }
  }

  async remove(line: CartLine): Promise<void> {
    if (this.pending() || !this.editable()) return;
    this.pending.set(line.key);
    this.feedback.set('');
    try {
      const panel = this.panel()?.nativeElement;
      const focused = panel?.querySelector<HTMLElement>('.preview-remove:focus');
      const row = focused?.closest('li');
      const neighbor = row?.nextElementSibling ?? row?.previousElementSibling;
      await this.cart.remove(line.key);
      if (focused) {
        const next = neighbor?.querySelector<HTMLButtonElement>('.preview-remove');
        (next ?? panel?.querySelector<HTMLButtonElement>('.preview-close'))?.focus();
      }
    } catch {
      this.feedback.set('No pudimos quitar el producto. Inténtalo de nuevo.');
    } finally {
      this.pending.set(null);
    }
  }

  reposition(): void {
    if (this.panel()?.nativeElement.matches(':popover-open')) this.position();
  }

  position(): void {
    const trigger = this.trigger().nativeElement.getBoundingClientRect();
    const panel = this.panel()!.nativeElement;
    if (trigger.bottom <= 0 || trigger.top >= window.innerHeight) {
      this.close();
      return;
    }
    panel.style.setProperty('--preview-top', trigger.bottom + 'px');
    panel.style.setProperty('--preview-right', document.documentElement.clientWidth - trigger.right + 'px');
  }
}
