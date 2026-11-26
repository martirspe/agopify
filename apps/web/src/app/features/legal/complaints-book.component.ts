import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DsIconComponent } from '@agopify/ui';
import { PLATFORM_LEGAL } from './legal-identity';

@Component({
  selector: 'app-complaints-book',
  imports: [DsIconComponent],
  templateUrl: './complaints-book.component.html',
  styleUrl: './complaints-book.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComplaintsBookComponent {
  readonly legal = PLATFORM_LEGAL;
}
