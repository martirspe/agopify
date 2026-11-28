import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The existing console viewport, shared by business and platform sessions. */
@Component({
  selector: 'app-console-workspace',
  standalone: true,
  templateUrl: './console-workspace.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleWorkspaceComponent {
  readonly trial = input(false);
  readonly collapsed = input(false);
  readonly assistantInset = input<string | null>(null);
}
