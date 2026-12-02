const CONSOLE_ROOTS = new Set([
  'products',
  'shipping',
  'store',
  'seller',
  'knowledge',
  'channels',
  'messages',
  'orders',
  'appointments',
  'metrics',
  'inventory',
  'coupons',
  'payments',
  'integrations',
  'commerce-integrations',
  'plans',
  'billing',
  'domain',
  'instagram',
  'tracking',
  'team',
  'settings',
  'profile',
  'help',
  'tiktok-live',
]);

/** Accept known console routes, with no external origin or encoded path separators. */
export function authRedirect(value: string | null): string {
  if (!value || /[\\\u0000-\u001f]|%2f|%5c/i.test(value))
    return '/products';
  if (/^\/(?:[?#]|$)/.test(value)) return value;
  if (!/^\/[a-z-]+(?:[/?#]|$)/.test(value)) return '/products';
  return CONSOLE_ROOTS.has(value.slice(1).split(/[/?#]/)[0]) ? value : '/products';
}
