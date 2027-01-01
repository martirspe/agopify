import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DsIconComponent, type DsIconName } from '@agopify/ui';
import { StoreStateService } from '../core/store-state.service';
import { themeSocialLinks } from '../core/theme-navigation';

@Component({
  selector: 'store-social-links',
  imports: [DsIconComponent],
  templateUrl: './theme-social-links.component.html',
  styleUrl: './theme-social-links.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeSocialLinksComponent {
  readonly icons: Readonly<Record<string, DsIconName>> = {
    Instagram: 'instagram',
    Facebook: 'users',
    TikTok: 'play',
  };
  private readonly state = inject(StoreStateService);
  readonly links = computed(() => {
    const store = this.state.store();
    return store ? themeSocialLinks(store.templateContent) : [];
  });
}
