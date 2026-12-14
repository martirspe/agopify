import { inject } from '@angular/core';
import { type CanActivateFn, RedirectCommand, Router } from '@angular/router';

const aliases = {
  orders: { pestana: 'tab', estado: 'status', canal: 'channel', pago: 'payment', entrega: 'delivery', ocultarArchivados: 'hideArchived' },
  inventory: { orden: 'sort', direccion: 'direction', ocultar: 'hideColumns', columnas: 'columns', pagina: 'page', porPagina: 'pageSize' },
  collections: { estado: 'status', orden: 'direction', ocultar: 'hideColumns', columnas: 'columns' },
  channels: { canal: 'channel' },
};

const inventoryColumns: Record<string, string> = { disponible: 'available', limite: 'unlimited' };
const collectionColumns: Record<string, string> = { imagen: 'image', productos: 'products', condiciones: 'conditions', canales: 'channels' };

export function normalizeFilterUrl(scope: keyof typeof aliases, params: Record<string, string | string[]>) {
  const normalized: Record<string, string | string[]> = Object.create(null);
  const names: Record<string, string> = aliases[scope];
  for (const [key, raw] of Object.entries(params)) {
    const name = Object.hasOwn(names, key) ? names[key] : key;
    if (name !== key && Object.hasOwn(params, name)) continue;
    const normalize = (value: string) => {
      if (scope === 'orders' && name === 'tab' && value === 'todos') return 'all';
      if (scope === 'inventory' && name === 'stock' && value === 'bajo') return 'low';
      if (scope === 'inventory' && name === 'sort' && value === 'producto') return 'product';
      if (scope === 'inventory' && name === 'sort' && value === 'disponible') return 'available';
      if (name === 'columns' || name === 'hideColumns') {
        const columns = scope === 'inventory' ? inventoryColumns : collectionColumns;
        return value.split(',').map(column => Object.hasOwn(columns, column) ? columns[column] : column).join(',');
      }
      return value;
    };
    normalized[name] = Array.isArray(raw) ? raw.map(normalize) : normalize(raw);
  }
  return normalized;
}

export function canonicalFilterUrl(scope: keyof typeof aliases): CanActivateFn {
  return (_, state) => {
    const router = inject(Router);
    const url = router.parseUrl(state.url);
    const original = url.toString();
    url.queryParams = normalizeFilterUrl(scope, url.queryParams);
    return url.toString() === original ? true : new RedirectCommand(url, { replaceUrl: true });
  };
}
