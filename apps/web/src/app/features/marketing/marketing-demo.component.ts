import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';

const STAGES = {
  recommend: {
    id: 'recommend',
    label: 'Recomienda',
    messages: [
      'Hola, busco unas zapatillas Urbana en mi talla.',
      '¿Qué talla usas?',
      'La 40.',
      'La Urbana en talla 40 está disponible. Cuesta S/ 189.00.',
    ],
  },
  checkout: {
    id: 'checkout',
    label: 'Cobra',
    messages: [
      'Quiero una. ¿Puedo recogerla en tienda?',
      '¿Confirmas una Urbana talla 40 por S/ 189.00 con retiro en tienda?',
      'Sí, confirmo.',
      'Aquí tienes el enlace de pago de demostración.',
    ],
  },
  handoff: {
    id: 'handoff',
    label: 'Responde tú',
    messages: [
      'Es para un regalo. ¿Me ayudas a elegir la talla?',
      'Hola, te atiendo yo. ¿Qué talla suele usar la persona que recibirá el regalo?',
    ],
  },
} as const;

type DemoStage = keyof typeof STAGES;

@Component({
  selector: 'app-marketing-demo',
  imports: [DsButtonComponent, DsIconComponent],
  templateUrl: './marketing-demo.component.html',
  styleUrl: './marketing-demo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingDemoComponent {
  readonly demoStage = signal<DemoStage>('recommend');
  readonly stages = Object.values(STAGES);
  readonly activeStage = computed(() => STAGES[this.demoStage()]);

  selectStage(stage: DemoStage): void {
    this.demoStage.set(stage);
  }
}
