import { authRedirect } from './auth-redirect';

describe('Auth return paths', () => {
  it('preserves actual console routes and filters', () => {
    expect(authRedirect('/orders?status=PAID')).toBe('/orders?status=PAID');
    expect(authRedirect('/store/editor')).toBe('/store/editor');
  });
  it('rejects external, malformed and authentication destinations', () => {
    for (const path of ['//evil.test', '/\\evil.test', 'https://evil.test', '/auth/login', '/app/orders', '/orders%2f%2fevil.test', null]) expect(authRedirect(path)).toBe('/products');
  });
});
