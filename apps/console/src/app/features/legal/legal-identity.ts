import { environment } from '../../../environments/environment';
/**
 * Owner of Agopify shown in the legal documents, the marketing footer and the signup forms.
 * The site is prerendered, so these values are fixed at build time; null renders "por configurar".
 */
export const PLATFORM_LEGAL = {
  brand: 'Agopify',
  legalName: 'MARRSO S.A.C.',
  ruc: '20613518895',
  address: 'Cal. 6 Mza. R Lote 22B Int. 3, A.H. Enrique Montenegro',
  email: 'legal@agopify.com',
  complaintsBookUrl: 'https://agopify.reclamofacil.com/',
  /** Registro Nacional de Protección de Datos Personales; null until the data bank is registered. */
  dataBankCode: null as string | null,
} as const;

/** Must match `LEGAL_TERMS_VERSION` in `apps/api/src/auth/legal-terms.ts`. */
export const LEGAL_UPDATED_AT = '2026-11-02';

export const LEGAL_LINKS = {
  terms: environment.marketingUrl + '/terminos',
  privacy: environment.marketingUrl + '/privacidad',
  cookies: environment.marketingUrl + '/cookies',
  billing: environment.marketingUrl + '/planes-pagos-y-reembolsos',
  dataProcessing: environment.marketingUrl + '/tratamiento-de-datos',
  acceptableUse: environment.marketingUrl + '/uso-aceptable',
  center: environment.marketingUrl + '/legal',
} as const;
