import type { DsIconName } from '@agopify/ui';

export type ContextLink = { label: string; path: string; icon: DsIconName; section?: string };
export type ConsoleContext = { id: 'settings'; label: string; groups: { label: string; items: ContextLink[] }[] };
export const STORE_SECTIONS = [
  { label: 'Temas', section: 'temas', icon: 'palette' },
  { label: 'Identidad y contacto', section: 'identidad', icon: 'store' },
  { label: 'Preferencias', section: 'preferencias', icon: 'settings' },
  { label: 'Datos legales', section: 'legal', icon: 'fileText' },
  { label: 'Automatizaciones', section: 'automatizaciones', icon: 'sparkles' },
] satisfies { label: string; section: string; icon: DsIconName }[];
export const STORE_NAV_ITEMS: ContextLink[] = [
  ...STORE_SECTIONS.map(item => ({ ...item, path: '/store' })),
  { label: 'Dominio propio', path: '/domain', icon: 'globe' },
  { label: 'Analítica de la tienda', path: '/tracking', icon: 'chartColumn' },
];

export const CONSOLE_CONTEXTS: ConsoleContext[] = [
  { id: 'settings', label: 'Configuración', groups: [
    { label: 'Tu negocio', items: [
      { label: 'General', path: '/settings', icon: 'store' },
      { label: 'Equipo', path: '/team', icon: 'users' },
      { label: 'Envíos', path: '/settings/shipping', icon: 'truck' },
    ] },
    { label: 'Suscripción', items: [
      { label: 'Tu plan', path: '/plans', icon: 'creditCard' },
      { label: 'Facturación', path: '/billing', icon: 'fileText' },
    ] },
  ] },
];

export function contextForUrl(url: string): ConsoleContext | undefined {
  const path = url.split(/[?#]/)[0];
  return CONSOLE_CONTEXTS.find(context => context.groups.some(group => group.items.some(item => item.path === path)));
}
export function isContextLinkActive(item: ContextLink, url: string): boolean {
  const [path, query] = url.split('#')[0].split('?');
  return item.path === path && (!item.section || item.section === (new URLSearchParams(query).get('seccion') || 'temas'));
}
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}
