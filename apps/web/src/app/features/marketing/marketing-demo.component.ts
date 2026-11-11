import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';

const STAGES = {
  recommend: {
    id: 'recommend',
    label: 'Recomienda',
    buyer: 'Hola, ¿tienen la Urbana en talla 40?',
    reply: '¡Sí! La Urbana está disponible en talla 40. Cuesta S/ 189.00.',
  },
  checkout: {
    id: 'checkout',
    label: 'Cobra',
    buyer: 'Quiero una. ¿Puedo recogerla en tienda?',
    reply: 'Claro. Te envío el enlace de Mercado Pago para confirmar tu pedido.',
  },
  handoff: {
    id: 'handoff',
    label: 'Responde tú',
    buyer: 'Es para un regalo. ¿Me ayudas a elegir la talla?',
    reply: 'Hola, te atiendo yo. ¿Qué talla suele usar la persona que recibirá el regalo?',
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
