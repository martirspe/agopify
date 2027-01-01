import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import type { PublicCollection, PublicCollectionDetail, PublicOrder, PublicProductList } from '@agopify/contracts';
import { STORE_PROXY_PREFIX } from './store-context';
import { TemplateDemo } from './template-demo';
import { templateDemoInterceptor } from './template-demo.interceptor';
import { TEMPLATE_DEMO_ORDER } from '../demos/template-demo-data';

describe('Template demo catalog queries', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [
    provideHttpClient(withInterceptors([templateDemoInterceptor])),
    { provide: TemplateDemo, useValue: { template: 'selecta', origin: 'http://localhost' } },
  ] }));

  it('applies category parameters supplied through HttpClient', async () => {
    const result = await firstValueFrom(TestBed.inject(HttpClient).get<PublicProductList>(`${STORE_PROXY_PREFIX}/products`, {
      params: { category: 'Belleza > Sets de regalo' },
    }));
    expect(result.total).toBe(2);
    expect(result.items.map(p => p.handle)).toEqual(['set-icono', 'set-osadia']);
  });

  it('applies sorting and page size together', async () => {
    const result = await firstValueFrom(TestBed.inject(HttpClient).get<PublicProductList>(`${STORE_PROXY_PREFIX}/products`, {
      params: { sort: 'price-asc', pageSize: '1' },
    }));
    expect(result.total).toBe(4);
    expect(result.items.map(p => p.handle)).toEqual(['locion-icono']);
  });

  it('resolves collection links with their matching demo products', async () => {
    const http = TestBed.inject(HttpClient);
    const url = `${STORE_PROXY_PREFIX}/collections`;
    const collections = await firstValueFrom(http.get<PublicCollection[]>(url));
    expect(collections.map(({ handle }) => handle)).toContain('belleza');

    const collection = await firstValueFrom(http.get<PublicCollectionDetail>(`${url}/belleza`));
    expect(collection.items).toHaveLength(4);
    await expect(firstValueFrom(http.get(`${url}/otra-tienda`))).rejects.toMatchObject({ status: 404 });
  });
});

describe('Demo order confirmation', () => {
  it.each(['classic', 'selecta', 'stride'])('serves the read-only confirmation for %s', async template => {
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([templateDemoInterceptor])),
      { provide: TemplateDemo, useValue: { template, origin: 'http://localhost' } },
    ] });
    const http = TestBed.inject(HttpClient);
    const url = `${STORE_PROXY_PREFIX}/orders/${TEMPLATE_DEMO_ORDER.id}`;
    const params = { token: TEMPLATE_DEMO_ORDER.token };

    await expect(firstValueFrom(http.get(url))).rejects.toMatchObject({ status: 404 });
    const order = await firstValueFrom(http.get<PublicOrder>(url, { params }));
    expect(order.status).toBe('PAID');
    expect(order.totalCents).toBe(order.items[0].totalCents);
    await expect(firstValueFrom(http.post(`${url}/pay`, params))).rejects.toMatchObject({ status: 405 });
  });
});
