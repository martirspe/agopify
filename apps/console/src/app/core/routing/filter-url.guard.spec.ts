import { describe, expect, it } from 'vitest';
import { normalizeFilterUrl } from './filter-url.guard';

describe('Console filter URL migration', () => {
  it('preserves order filters and gives canonical keys precedence', () => {
    expect(normalizeFilterUrl('orders', {
      pestana: 'todos', canal: 'MANUAL', channel: 'WEB', estado: 'PAID', q: 'Pago',
    })).toEqual({ tab: 'all', channel: 'WEB', status: 'PAID', q: 'Pago' });
  });

  it('normalizes inventory and collection columns without changing their ordering', () => {
    expect(normalizeFilterUrl('inventory', { stock: 'bajo', orden: 'disponible', columnas: 'sku,limite' }))
      .toEqual({ stock: 'low', sort: 'available', columns: 'sku,unlimited' });
    expect(normalizeFilterUrl('collections', { orden: 'desc', ocultar: 'imagen,canales' }))
      .toEqual({ direction: 'desc', hideColumns: 'image,channels' });
    expect(normalizeFilterUrl('channels', { canal: 'instagram' })).toEqual({ channel: 'instagram' });
  });
});
