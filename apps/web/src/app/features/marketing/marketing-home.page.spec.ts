import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketingHomePage } from './marketing-home.page';

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});
describe('Marketing commercial landing', () => {
  it('keeps the key conversion links and product story reachable', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingHomePage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('.hero a[href="http://localhost:4201/auth/register"]')).not.toBeNull();
    expect(host.querySelector('.hero__trial')?.textContent).toContain('Prueba Inicia 7 días gratis');
    const trialPlans = Array.from(host.querySelectorAll('#planes .plans__row')).filter(
      (row) => row.querySelector('a')?.textContent?.includes('Probar gratis'),
    );
    expect(trialPlans).toHaveLength(1);
    expect(trialPlans[0].querySelector('h3')?.textContent).toBe('Inicia');
    expect(trialPlans[0].querySelector('a')?.getAttribute('href')).toBe('http://localhost:4201/auth/register');
    expect(host.querySelector('.hero #demo button')).not.toBeNull();
    for (const link of host.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
      expect(host.querySelector(link.hash), link.hash).not.toBeNull();
    }
    fixture.destroy();
  });

  it('restores the shared preference and cycles all modes by click', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const root = document.documentElement;
    const fixture = TestBed.createComponent(MarketingHomePage);
    const onChange = vi.fn((event: Event) => {
      root.dataset['appearance'] = (event as CustomEvent<string>).detail;
      window.dispatchEvent(new Event('agopify:appearance-changed'));
    });
    root.dataset['appearance'] = 'dark';
    window.addEventListener('agopify:set-appearance', onChange);
    try {
      fixture.detectChanges();
      await fixture.whenStable();
      const host: HTMLElement = fixture.nativeElement;
      const button = host.querySelector<HTMLButtonElement>('ds-appearance button')!;
      expect(button.title).toBe('Apariencia: Oscuro. Cambiar a sistema');

      for (const [value, label, next] of [
        ['system', 'Sistema', 'claro'],
        ['light', 'Claro', 'oscuro'],
        ['dark', 'Oscuro', 'sistema'],
      ]) {
        button.click();
        await fixture.whenStable();
        expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ detail: value }));
        expect(button.getAttribute('aria-label')).toBe('Apariencia: ' + label + '. Cambiar a ' + next);
      }
    } finally {
      window.removeEventListener('agopify:set-appearance', onChange);
      delete root.dataset['appearance'];
      fixture.destroy();
    }
  });

  it('changes the storefront preview without leaving the landing', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingHomePage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const storefront = host.querySelector('#tienda')!;
    const classic = Array.from(storefront.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Clásica',
    )!;
    expect(storefront.querySelector('img')?.getAttribute('src')).toBe(
      '/template-previews/selecta.webp?v=storefront-demo',
    );
    classic.click();
    fixture.detectChanges();
    expect(classic.getAttribute('aria-pressed')).toBe('true');
    expect(storefront.querySelector('img')?.getAttribute('src')).toBe(
      '/template-previews/classic.webp?v=storefront-demo',
    );
    expect(storefront.querySelector('figcaption')?.textContent).toContain('Clásica');
    expect(storefront.querySelector('.storefront__demo')?.getAttribute('href')).toMatch(/\/_templates\/classic\/$/);
    fixture.destroy();
  });
});

describe('Marketing mobile navigation', () => {
  it('dismisses the panel when a visitor clicks outside it', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingHomePage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    document.body.append(host);
    const menu = host.querySelector<HTMLDetailsElement>('.mobile-menu')!;
    menu.open = true;
    menu.querySelector('nav')!.click();
    expect(menu.open).toBe(true);
    host.querySelector('h1')!.click();
    expect(menu.open).toBe(false);
    fixture.destroy();
    host.remove();
  });

  it('lets native anchor activation complete before hiding the menu', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingHomePage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const menu = host.querySelector<HTMLDetailsElement>('.mobile-menu')!;
    const link = menu.querySelector<HTMLAnchorElement>('a[href="#planes"]')!;
    menu.open = true;
    vi.useFakeTimers();
    let openDuringActivation = false;
    let prevented = true;
    link.addEventListener('click', (event) => {
      openDuringActivation = menu.open;
      prevented = event.defaultPrevented;
    });
    link.click();
    expect(openDuringActivation).toBe(true);
    expect(prevented).toBe(false);
    vi.runAllTimers();
    expect(menu.open).toBe(false);
    fixture.destroy();
  });
  it('closes with Escape and returns focus to the summary', async () => {
    await TestBed.configureTestingModule({
      imports: [MarketingHomePage],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(MarketingHomePage);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    document.body.append(host);
    const menu = host.querySelector<HTMLDetailsElement>('.mobile-menu')!;
    const summary = menu.querySelector('summary')!;
    menu.open = true;
    menu.querySelector<HTMLAnchorElement>('a')!.focus();
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    fixture.destroy();
    host.remove();
  });
});
