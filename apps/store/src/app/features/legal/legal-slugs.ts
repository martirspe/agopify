export const LEGAL_SLUGS = [
  'terminos',
  'privacidad',
  'cookies',
  'envios-y-entregas',
  'cambios-y-devoluciones',
  'promociones-y-cupones',
] as const;

export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export const LEGAL_LINKS: { slug: LegalSlug; label: string }[] = [
  { slug: 'terminos', label: 'Términos y condiciones' },
  { slug: 'privacidad', label: 'Privacidad' },
  { slug: 'cookies', label: 'Cookies' },
  { slug: 'envios-y-entregas', label: 'Envíos' },
  { slug: 'cambios-y-devoluciones', label: 'Cambios y devoluciones' },
  { slug: 'promociones-y-cupones', label: 'Promociones' },
];
