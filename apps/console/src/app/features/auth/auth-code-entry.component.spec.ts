import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthCodeEntryComponent } from './auth-code-entry.component';

afterEach(() => TestBed.resetTestingModule());

describe('Email code entry', () => {
  it('requires six digits and does not submit again while verification is busy', async () => {
    TestBed.configureTestingModule({ imports: [AuthCodeEntryComponent] });
    const fixture = TestBed.createComponent(AuthCodeEntryComponent);
    fixture.detectChanges(); await fixture.whenStable();
    const emit = vi.fn(); fixture.componentInstance.verifyCode.subscribe(emit);
    fixture.componentInstance.form.controls.code.setValue('123');
    fixture.componentInstance.submit(); expect(emit).not.toHaveBeenCalled();
    fixture.componentInstance.form.controls.code.setValue('123456');
    fixture.componentInstance.submit(); expect(emit).toHaveBeenCalledWith('123456');
    fixture.componentRef.setInput('busy', true); fixture.detectChanges();
    fixture.componentInstance.submit(); expect(emit).toHaveBeenCalledTimes(1);
  });

  it('clears the preceding code and restores input focus after a resend', async () => {
    TestBed.configureTestingModule({ imports: [AuthCodeEntryComponent] });
    const fixture = TestBed.createComponent(AuthCodeEntryComponent);
    fixture.componentRef.setInput('resetKey', 1); fixture.detectChanges(); await fixture.whenStable();
    fixture.componentInstance.form.controls.code.setValue('123456');
    fixture.componentRef.setInput('resetKey', 2); fixture.detectChanges();
    expect(fixture.componentInstance.form.controls.code.value).toBe('');
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('input'));
  });
});
