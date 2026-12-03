import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DsSelectComponent } from '@agopify/ui';

@Component({
  imports: [DsSelectComponent],
  template: `
    <label>Orden
      <ds-select>
        <select [value]="value()" (change)="value.set($any($event.target).value)">
          <option value="producto">Producto</option>
          <option value="sku">SKU</option>
        </select>
      </ds-select>
    </label>
  `,
})
class SelectHost {
  readonly value = signal('producto');
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shared responsive select', () => {
  it('keeps the native picker on touch and restores native focus attributes when switching back', () => {
    const media = new EventTarget() as EventTarget & { matches: boolean };
    media.matches = false;
    const matchMedia = vi.fn(() => media);
    vi.stubGlobal('matchMedia', matchMedia);
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
    Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: vi.fn() });
    try {
      const fixture = TestBed.createComponent(SelectHost);
      fixture.detectChanges();
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const native = element.querySelector('select')!;
      expect(matchMedia).toHaveBeenCalledWith(expect.stringContaining('(pointer: coarse)'));
      expect(element.querySelector('[role="combobox"]')).not.toBeNull();
      expect(native.getAttribute('aria-hidden')).toBe('true');

      media.matches = true;
      media.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(element.querySelector('[role="combobox"]')).toBeNull();
      expect(native.hasAttribute('aria-hidden')).toBe(false);
      expect(native.hasAttribute('tabindex')).toBe(false);
      native.value = 'sku';
      native.dispatchEvent(new Event('change', { bubbles: true }));
      expect(fixture.componentInstance.value()).toBe('sku');
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'showPopover', original);
      else Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    }
  });
});
