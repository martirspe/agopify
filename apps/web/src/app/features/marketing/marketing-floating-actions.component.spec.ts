import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { MarketingFloatingActionsComponent } from './marketing-floating-actions.component';

const replyUrl = '/api/v1/console-assistant/public/reply';

afterEach(() => TestBed.resetTestingModule());

describe('Ago Guía', () => {
  it('restores a rate-limited question and retries once with the keyboard', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingFloatingActionsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingFloatingActionsComponent);
    const http = TestBed.inject(HttpTestingController);
    const component = fixture.componentInstance;
    component.advisorOpen.set(true);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('#ago-heading')?.textContent).toBe('Ago Guía');
    expect(host.querySelector('[aria-controls="ago-marketing-panel"]')?.textContent).toContain('Ago Guía');
    const composer = host.querySelector('textarea')!;
    const question = 'Muéstrame un ejemplo de venta con Ago Atención.';
    host.querySelector<HTMLButtonElement>('.ago-suggestions button')!.click();
    fixture.detectChanges();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Ago está pensando…');
    http.expectOne(replyUrl).flush({}, { status: 429, statusText: 'Too Many Requests' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(composer.value).toBe(question);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Espera un momento');

    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }));
    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    http.expectNone(replyUrl);
    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    const retry = http.expectOne(replyUrl);
    expect(retry.request.body).toEqual({ prompt: question, history: [] });
    retry.flush({ text: 'Puedes probar Ago Atención antes de activarlo.' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('[role="log"]')?.textContent).toContain('Puedes probar');
    fixture.destroy();
    const reopened = TestBed.createComponent(MarketingFloatingActionsComponent);
    reopened.componentInstance.advisorOpen.set(true);
    reopened.detectChanges();
    await reopened.whenStable();
    reopened.detectChanges();
    const panel: HTMLElement = reopened.nativeElement;
    expect(panel.querySelector('[role="log"]')?.textContent).toContain('Puedes probar');
    panel.querySelector<HTMLButtonElement>('[aria-label="Nueva conversación"]')!.click();
    expect(reopened.componentInstance.advisorMessages()).toEqual([]);
    expect(panel.ownerDocument.defaultView?.sessionStorage.getItem('agopify.ago.history.v1')).toBeNull();
    http.verify();
  });
});
