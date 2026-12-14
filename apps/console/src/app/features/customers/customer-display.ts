export const customerChannelLabels: Record<string, string> = {
  WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram', TIKTOK_LIVE: 'TikTok LIVE', WEB: 'Tienda online', MANUAL: 'Manual',
};

export function formatCustomerMoney(totalCents: number, currency: string) {
  return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(totalCents / 100);
}
