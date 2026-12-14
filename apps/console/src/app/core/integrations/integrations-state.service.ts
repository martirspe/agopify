import { Injectable, computed, inject, signal } from '@angular/core';
import type { DsIconName } from '@agopify/ui';
import type { IntegrationKey } from '../api/billing-api.service';
import { IntegrationState, IntegrationsApiService } from '../api/integrations-api.service';

export type IntegrationInfo = {
  key: IntegrationKey;
  name: string;
  summary: string;
  /** Console destination once the integration is on (Configurar / deep link). */
  path: string;
  navLabel: string;
  icon: DsIconName;
  /** Sidebar group when `sidebar` is true. */
  group: 'catalog' | 'connect' | 'results' | 'footer';
  /**
   * When false, the integration is configured inside another hub (e.g. Instagram in Canales)
   * and must not inject a sibling rail item.
   */
  sidebar?: boolean;
};

export const INTEGRATIONS: IntegrationInfo[] = [
  {
    key: 'tiktok_live', name: 'TikTok LIVE',
    summary: 'Organiza tus ventas en vivo con ofertas, reservas y pagos. Registra los mensajes y comparte las respuestas manualmente desde el panel; esta conexión no lee ni responde comentarios automáticamente.',
    path: '/channels/tiktok-live', navLabel: 'TikTok LIVE', icon: 'radio', group: 'connect',
    sidebar: false,
  },
  {
    key: 'store',
    name: 'Tienda web',
    summary: 'Publica tu catálogo y recibe pedidos desde una tienda web incluida desde el plan Crece.',
    path: '/store',
    navLabel: 'Tienda web',
    icon: 'store',
    group: 'catalog',
  },
  {
    key: 'instagram',
    name: 'Instagram Direct',
    summary: 'Ago responde los mensajes directos de tu cuenta profesional de Instagram.',
    path: '/channels?channel=instagram',
    navLabel: 'Instagram',
    icon: 'instagram',
    group: 'connect',
    sidebar: false,
  },
  {
    key: 'custom_domain',
    name: 'Dominio propio',
    summary: 'Usa tu propio dominio (p. ej. www.tumarca.pe) para la tienda cuando esté activa.',
    path: '/domain',
    navLabel: 'Dominio propio',
    icon: 'globe',
    group: 'catalog',
    sidebar: false,
  },
  {
    key: 'tracking',
    name: 'Píxel y Analytics',
    summary: 'Mide tu tienda con el píxel de Meta y Google Analytics desde el plan Crece.',
    path: '/tracking',
    navLabel: 'Analítica de la tienda',
    icon: 'chartLine',
    group: 'results',
    sidebar: false,
  },
  {
    key: 'team',
    name: 'Equipo',
    summary: 'Invita a tu equipo para atender mensajes y pedidos, cada uno con su propio acceso.',
    path: '/team',
    navLabel: 'Equipo',
    icon: 'users',
    group: 'footer',
  },
];

export function integrationInfo(key: IntegrationKey): IntegrationInfo {
  return INTEGRATIONS.find((item) => item.key === key) ?? INTEGRATIONS[0];
}

/** Integrations of the business, shared by the sidebar and the Integrations page. */
@Injectable({ providedIn: 'root' })
export class IntegrationsStateService {
  private readonly api = inject(IntegrationsApiService);

  readonly states = signal<IntegrationState[]>([]);
  readonly loaded = signal(false);

  /** Working now (on, in the plan, not paused): these show their page in the sidebar. */
  readonly active = computed(
    () => new Set(this.states().filter((state) => state.active).map((state) => state.key)),
  );

  async refresh(): Promise<IntegrationState[]> {
    const states = await this.api.list();
    this.set(states);
    return states;
  }

  set(states: IntegrationState[]): void {
    this.states.set(states);
    this.loaded.set(true);
  }

  isActive(key: IntegrationKey): boolean {
    return this.active().has(key);
  }
}
