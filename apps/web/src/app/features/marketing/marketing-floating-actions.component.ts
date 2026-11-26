import { DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { DsIconComponent } from '@agopify/ui';

@Component({
  selector: 'app-marketing-floating-actions',
  imports: [DsIconComponent],
  templateUrl: './marketing-floating-actions.component.html',
  styleUrl: './marketing-floating-actions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingFloatingActionsComponent {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  readonly showBackToTop = signal(false);
  readonly whatsappUrl =
    'https://wa.me/51957049957?text=' +
    encodeURIComponent('Hola, quisiera conocer más sobre Agopify. ¿Podemos conversar?');

  constructor() {
    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view) return;
      const update = () => {
        const hero = this.document.querySelector('.hero');
        this.showBackToTop.set(
          hero ? hero.getBoundingClientRect().bottom < 80 : view.scrollY > view.innerHeight * 0.7,
        );
      };
      update();
      view.addEventListener('scroll', update, { passive: true });
      view.addEventListener('resize', update, { passive: true });
      this.destroyRef.onDestroy(() => {
        view.removeEventListener('scroll', update);
        view.removeEventListener('resize', update);
      });
    });
  }

  goToTop(): void {
    const view = this.document.defaultView;
    if (!view) return;
    this.document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    view.scrollTo({
      top: 0,
      behavior: view.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
}
