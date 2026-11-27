import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';
import { DsToastService } from './ds-toast.service';

@Component({
  selector: 'ds-toast',
  imports: [DsIconComponent],
  templateUrl: './ds-toast.component.html',
  styleUrl: './ds-toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsToastComponent {
  protected readonly notifications = inject(DsToastService);
}
