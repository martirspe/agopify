import { Directive, signal } from '@angular/core';

@Directive({
  selector: 'textarea[appChatComposerInput]',
  host: {
    'data-focus-chrome': 'parent',
    '[attr.data-pointer-focus]': 'pointerFocused() ? "" : null',
    '(pointerdown)': 'pointerFocused.set(true)',
    '(blur)': 'pointerFocused.set(false)',
  },
})
export class ChatComposerInputDirective {
  protected readonly pointerFocused = signal(false);
}
