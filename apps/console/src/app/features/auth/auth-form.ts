import type { ElementRef } from '@angular/core';
import type { AbstractControl, ValidationErrors } from '@angular/forms';

export type FieldMessages = Partial<Record<'required' | 'email' | 'minlength' | 'maxlength' | 'passwordBytes', string>>;

export const TERMS_REQUIRED = 'Debes aceptar los Términos y Condiciones para continuar.';

/** First message for the control's current error, shown only once the visitor left the field or submitted. */
export function fieldError(control: AbstractControl, messages: FieldMessages): string | null {
  if (!control.touched || !control.errors) return null;
  if (control.hasError('passwordBytes')) return 'La contraseña es demasiado larga. Prueba con una frase más corta.';
  if (control.hasError('maxlength')) return 'Este campo supera la longitud permitida.';
  const key = (Object.keys(messages) as Array<keyof FieldMessages>).find((name) => control.hasError(name));
  return key ? (messages[key] ?? null) : null;
}

export function passwordBytesValidator(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && new TextEncoder().encode(control.value).length > 72 ? { passwordBytes: true } : null;
}

/** Account credentials count Unicode code points; legacy invite forms retain their byte limit. */
export function accountPasswordValidator(control: AbstractControl): ValidationErrors | null {
  const length = typeof control.value === 'string' ? [...control.value].length : 0;
  if (!length) return null;
  return length < 15 ? { minlength: true } : length > 128 ? { maxlength: true } : null;
}

export function accountPasswordMaxLengthValidator(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'string' && [...control.value].length > 128 ? { maxlength: true } : null;
}

export function focusFirstInvalid(host: ElementRef<HTMLElement>): void {
  host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
}
