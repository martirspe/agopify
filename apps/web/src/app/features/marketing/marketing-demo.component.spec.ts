import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { MarketingDemoComponent } from './marketing-demo.component';

afterEach(() => TestBed.resetTestingModule());
describe('Marketing sales example', () => {
  it('asks for size before checking availability and confirms the order before the demo payment', async () => {
    await TestBed.configureTestingModule({ imports: [MarketingDemoComponent] }).compileComponents();
    const fixture = TestBed.createComponent(MarketingDemoComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const controls = Array.from(host.querySelectorAll<HTMLButtonElement>('.demo__controls button'));
    expect(controls.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    expect(host.querySelector('.demo__product')).not.toBeNull();
    expect(host.querySelector('.demo__chat-header')?.textContent).toContain('Ago');
    expect(host.querySelector('.demo__product')?.textContent).toContain('Catálogo ficticio');
    const messages = () => Array.from(host.querySelectorAll('.demo__bubble'), (node) => node.textContent ?? '');
    expect(messages()[1]).toContain('Ago:');
    expect(messages()[1]).toContain('¿Qué talla usas?');
    expect(messages()[2]).toContain('La 40.');
    expect(messages()[3]).toContain('está disponible');
    controls[1].click();
    fixture.detectChanges();
    expect(host.querySelector('.demo__product')).toBeNull();
    expect(messages()[1]).toContain('¿Confirmas una Urbana talla 40 por S/ 189.00 con retiro en tienda?');
    expect(messages()[2]).toContain('Sí, confirmo.');
    expect(messages()[3]).toContain('enlace de pago de demostración');
    expect(host.querySelector('.demo__payment')?.textContent).toContain('Enlace de pago de demostración');
    controls[2].click();
    fixture.detectChanges();
    expect(host.querySelector('.demo__payment')).toBeNull();
    expect(host.querySelector('.demo__handoff')?.textContent).toContain('se pausa en este chat');
    expect(host.querySelector('.demo__chat-header')?.textContent).toContain('Tú estás atendiendo');
    expect(controls.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'true',
    ]);
    controls[0].click();
    fixture.detectChanges();
    expect(host.querySelector('.demo__product img')).not.toBeNull();
    expect(host.querySelector('.demo__handoff')).toBeNull();
    expect(controls.every((button) => button.type === 'button')).toBe(true);
  });
});
