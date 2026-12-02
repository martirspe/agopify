import { authRedirect } from './auth-redirect';

describe('Auth return paths', () => {
  it('preserves actual console routes and filters', () => {
    expect(authRedirect('/')).toBe('/');
    expect(authRedirect('/?ago=integration')).toBe('/?ago=integration');
    expect(authRedirect('/orders?status=PAID')).toBe('/orders?status=PAID');
    expect(authRedirect('/appointments')).toBe('/appointments');
    expect(authRedirect('/knowledge')).toBe('/knowledge');
    expect(authRedirect('/store/editor')).toBe('/store/editor');
    expect(authRedirect('/billing?status=SUCCEEDED&page=2')).toBe('/billing?status=SUCCEEDED&page=2');
  });
  it('rejects external, malformed and authentication destinations', () => {
    for (const path of ['//evil.test', '/\\evil.test', 'https://evil.test', '/auth/login', '/app/orders', '/orders%2f%2fevil.test', null]) expect(authRedirect(path)).toBe('/products');
  });
});
