import type { DsIconName } from '@agopify/ui';

export type SellerSectionId =
  | 'profile'
  | 'knowledge'
  | 'advanced';

export type SellerSection = {
  id: SellerSectionId;
  label: string;
  hint: string;
  icon: DsIconName;
};

export const SELLER_SECTIONS: SellerSection[] = [
  { id: 'profile', label: 'Perfil y canales', hint: 'Identidad del vendedor y dónde atiende', icon: 'user' },
  { id: 'knowledge', label: 'Conocimiento', hint: 'Políticas del negocio (envíos, cambios, pagos…)', icon: 'bookOpen' },
  { id: 'advanced', label: 'Actividad', hint: 'Resultados recientes de este vendedor', icon: 'slidersHorizontal' },
];

export function asSellerSection(value: string | null): SellerSectionId | null {
  if (value === 'rules' || value === 'personality' || value === 'sales') return 'profile';
  return SELLER_SECTIONS.some((section) => section.id === value)
    ? (value as SellerSectionId)
    : null;
}
