import type { DsIconName } from '@agopify/ui';

export type SellerSectionId =
  | 'profile'
  | 'advanced';

export type SellerSection = {
  id: SellerSectionId;
  label: string;
  hint: string;
  icon: DsIconName;
};

export const SELLER_SECTIONS: SellerSection[] = [
  { id: 'profile', label: 'Perfil y canales', hint: 'Define cómo se presenta tu agente y asigna sus canales de atención.', icon: 'user' },
  { id: 'advanced', label: 'Actividad', hint: 'Consulta cómo ha respondido este agente en los últimos 7 días.', icon: 'clock' },
];

export function asSellerSection(value: string | null): SellerSectionId | null {
  if (value === 'rules' || value === 'personality' || value === 'sales') return 'profile';
  return SELLER_SECTIONS.some((section) => section.id === value)
    ? (value as SellerSectionId)
    : null;
}
