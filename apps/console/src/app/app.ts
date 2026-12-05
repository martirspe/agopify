import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DsConfirmDialogComponent, DsToastComponent } from '@agopify/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, DsConfirmDialogComponent, DsToastComponent],
  template: `<router-outlet /><ds-confirm-dialog /><ds-toast class="console-toast-host" />`,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
    }
  `,
})
export class App {

}
