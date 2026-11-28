import { environment } from '../../../environments/environment';
import { DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DsIconComponent } from '@agopify/ui';

@Component({
  selector: 'app-marketing-floating-actions',
  imports: [DsIconComponent, FormsModule],
  templateUrl: './marketing-floating-actions.component.html',
  styleUrl: './marketing-floating-actions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingFloatingActionsComponent {
  readonly consoleUrl = environment.consoleUrl;
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  readonly showBackToTop = signal(false);
  readonly advisorOpen = signal(false);
  readonly advisorBusy = signal(false);
  readonly advisorDraft = signal('');
  readonly advisorMessages = signal<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  readonly advisorError = signal('');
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

  async askAdvisor(): Promise<void> {
    const prompt = this.advisorDraft().trim();
    if (!prompt || this.advisorBusy()) return;
    this.advisorDraft.set('');
    this.advisorError.set('');
    const history = this.advisorMessages().slice(-6).map(({ role, text }) => ({ role, text: text.slice(0, 2000) }));
    this.advisorMessages.update((messages) => [...messages, { role: 'user', text: prompt }]);
    this.advisorBusy.set(true);
    try {
      const reply = await firstValueFrom(this.http.post<{ text: string }>(
        `${environment.apiBaseUrl}/console-assistant/public/reply`, { prompt, history },
      ));
      this.advisorMessages.update((messages) => [...messages, { role: 'assistant', text: reply.text }]);
    } catch {
      this.advisorError.set('No pudimos responder ahora. Inténtalo de nuevo o revisa los planes.');
    } finally {
      this.advisorBusy.set(false);
    }
  }
}
