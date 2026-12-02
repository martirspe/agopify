import { ChangeDetectionStrategy, Component, OnDestroy, effect, inject, input } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { DsAppearanceComponent, DsIconComponent } from '@agopify/ui';

/** Shared authentication layout for business and platform access, invitations and account recovery. */
@Component({
  selector: 'app-auth-shell',
  standalone: true,
  imports: [DsAppearanceComponent, DsIconComponent],
  templateUrl: './auth-shell.component.html',
  styleUrl: './auth-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthShellComponent implements OnDestroy {
  readonly title = input.required<string>();
  readonly lead = input<string | null>(null);
  readonly centered = input(false);
  private readonly meta = inject(Meta);

  protected readonly year = new Date().getFullYear();

  constructor() {
    const pageTitle = inject(Title);
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    effect(() => pageTitle.setTitle(`${this.title()} — Agopify`));
  }

  ngOnDestroy(): void {
    this.meta.removeTag("name='robots'");
  }
}
