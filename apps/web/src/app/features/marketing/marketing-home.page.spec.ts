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
      '/template-previews/selecta.webp',
    );
    classic.click();
    fixture.detectChanges();
    expect(classic.getAttribute('aria-pressed')).toBe('true');
    expect(storefront.querySelector('img')?.getAttribute('src')).toBe(
      '/template-previews/classic.webp',
    );
    expect(storefront.querySelector('figcaption')?.textContent).toContain('Clásica');
    fixture.destroy();
  });
});

describe('Marketing mobile navigation', () => {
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
