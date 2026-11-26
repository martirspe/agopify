import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DsIconComponent } from '@agopify/ui';

/** Shared responsive layout for business access, invitations and account recovery. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [DsIconComponent],
  templateUrl: './auth-shell.component.html',
  styleUrl: './auth-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthShellComponent {
  readonly title = input.required<string>();
  readonly lead = input<string | null>(null);
  readonly centered = input(false);

  protected readonly year = new Date().getFullYear();
}
