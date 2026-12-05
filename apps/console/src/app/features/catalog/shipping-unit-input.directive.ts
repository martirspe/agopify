import { Directive, ElementRef, forwardRef, inject, input, type OnChanges } from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, type ControlValueAccessor, type ValidationErrors, type Validator } from '@angular/forms';

/** Keeps the form in canonical units while the input displays the selected unit. */
@Directive({
  selector: 'input[shippingUnitFactor]',
  providers: [{
    provide: NG_VALUE_ACCESSOR,
    useExisting: forwardRef(() => ShippingUnitInputDirective),
    multi: true,
  }, {
    provide: NG_VALIDATORS,
    useExisting: forwardRef(() => ShippingUnitInputDirective),
    multi: true,
  }],
  host: { '(input)': 'updateValue()', '(blur)': 'onTouched()' },
})
export class ShippingUnitInputDirective implements ControlValueAccessor, OnChanges, Validator {
  readonly shippingUnitFactor = input.required<number>();
  private readonly field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private canonicalValue: number | null = null;
  private onChange: (value: number | null) => void = () => {};
  protected onTouched: () => void = () => {};

  ngOnChanges(): void {
    this.renderValue();
  }

  writeValue(value: number | null): void {
    this.canonicalValue = value;
    this.renderValue();
  }

  registerOnChange(callback: (value: number | null) => void): void {
    this.onChange = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.onTouched = callback;
  }

  setDisabledState(disabled: boolean): void {
    this.field.disabled = disabled;
  }

  validate(): ValidationErrors | null {
    return this.field.validity.badInput ? { shippingNumber: true } : null;
  }

  protected updateValue(): void {
    const converted = this.field.valueAsNumber * this.shippingUnitFactor();
    this.canonicalValue = Number.isFinite(converted) ? converted : null;
    this.onChange(this.canonicalValue);
  }

  private renderValue(): void {
    const factor = this.shippingUnitFactor();
    this.field.value = this.canonicalValue == null
      ? ''
      : String(Number((this.canonicalValue / factor).toFixed(8)));
  }
}
