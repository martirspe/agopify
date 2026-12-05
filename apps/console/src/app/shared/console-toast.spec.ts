import { TestBed } from '@angular/core/testing';
import { DsToastComponent, DsToastService } from '@agopify/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('console notifications', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('pauses expiry until the pointer and keyboard focus both leave', () => {
    const notifications = TestBed.inject(DsToastService);
    const id = notifications.show('success', 'Conversación actualizada.')!;
    vi.advanceTimersByTime(2000);
    notifications.setPaused(id, 'pointer', true);
    notifications.setPaused(id, 'focus', true);
    vi.advanceTimersByTime(5000);
    notifications.setPaused(id, 'pointer', false);
    vi.advanceTimersByTime(5000);
    expect(notifications.toasts()).toHaveLength(1);

    notifications.setPaused(id, 'focus', false);
    vi.advanceTimersByTime(2999);
    expect(notifications.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(notifications.toasts()).toHaveLength(0);
  });

  it('deduplicates messages, caps the stack and keeps errors available until dismissal', () => {
    const notifications = TestBed.inject(DsToastService);
    const error = notifications.show('error', 'No pudimos completar la operación.')!;
    notifications.show('error', 'No pudimos completar la operación.');
    expect(notifications.toasts()).toHaveLength(1);
    for (const label of ['A', 'B', 'C', 'D']) notifications.success(label);
    expect(notifications.toasts().map(toast => toast.message)).toEqual([
      'C', 'B', 'A', 'No pudimos completar la operación.',
    ]);
    vi.advanceTimersByTime(5000);
    expect(notifications.toasts().map(toast => toast.message)).toEqual(['D', 'No pudimos completar la operación.']);
    vi.advanceTimersByTime(5000);
    expect(notifications.toasts().map(toast => toast.id)).toEqual([error]);
    notifications.dismiss(error);
    expect(notifications.toasts()).toHaveLength(0);
  });

  it('announces the result and supports closing it from the toast', () => {
    const fixture = TestBed.createComponent(DsToastComponent);
    const notifications = TestBed.inject(DsToastService);
    notifications.show('error', 'No pudimos actualizar la conversación.');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('No pudimos actualizar la conversación.');
    host.querySelector<HTMLButtonElement>('button[aria-label="Cerrar notificación"]')?.click();
    fixture.detectChanges();
    expect(host.querySelector('[data-tone="error"]')).toBeNull();
  });
});
