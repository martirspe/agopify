import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  afterNextRender,
  type OnChanges,
  type SimpleChanges,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';

@Component({
  selector: 'app-auth-code-entry',
  standalone: true,
  imports: [ReactiveFormsModule, DsButtonComponent, DsIconComponent],
  templateUrl: './auth-code-entry.component.html',
  styleUrl: './auth-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthCodeEntryComponent implements OnChanges {
  readonly email = input('');
  readonly busy = input(false);
  readonly resendIn = input(0);
  readonly actionLabel = input('Entrar con el código');
  readonly changeLabel = input('Cambiar correo');
  readonly resetKey = input<string | number>(0);
  readonly verifyCode = output<string>();
  readonly resendCode = output<void>();
  readonly changeEmail = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly form = inject(FormBuilder).nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  constructor() {
    afterNextRender(() => this.host.nativeElement.querySelector('input')?.focus());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['resetKey'] && !changes['resetKey'].firstChange) {
      this.form.reset();
      this.host.nativeElement.querySelector('input')?.focus();
    }
  }

  submit(): void {
    if (this.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.host.nativeElement.querySelector('input')?.focus();
      return;
    }
    this.verifyCode.emit(this.form.controls.code.value);
  }
}
