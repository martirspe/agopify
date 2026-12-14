import { convertToParamMap, type ParamMap } from '@angular/router';

// Read old bookmarks and saved views at the boundary. New writes use canonical keys.
const legacyKeys: Record<string, string> = {
  'tipo': 'kind',
  'estado': 'status',
  'tienda': 'publication',
  'inventario': 'inventory',
  'ocultarArchivados': 'hideArchived',
  'pagina': 'page',
  'proveedor': 'vendor',
  'etiqueta': 'tag',
  'categoria': 'category',
  'coleccion': 'collection',
  'marca': 'brand',
  'orden': 'sort',
  'columnas': 'columns',
  'ocultarColumnas': 'hideColumns',
  'mostrarColumnas': 'showColumns',
  'porPagina': 'pageSize',
  'vista': 'view',
};
const legacyColumns: Record<string, string> = {
  'tipo': 'kind',
  'estado': 'status',
  'tienda': 'publication',
  'inventario': 'inventory',
  'ocultarArchivados': 'hideArchived',
  'pagina': 'page',
  'proveedor': 'vendor',
  'etiqueta': 'tag',
  'categoria': 'category',
  'coleccion': 'collection',
  'marca': 'brand',
  'orden': 'sort',
  'columnas': 'columns',
  'ocultarColumnas': 'hideColumns',
  'mostrarColumnas': 'showColumns',
  'porPagina': 'pageSize',
  'vista': 'view',
  'producto': 'product',
  'canales': 'channels',
  'creado': 'created',
  'actualizado': 'updated',
};
const legacyValues: Record<string, Record<string, string>> = {
  "kind": {
    "todos": "all",
    "productos": "products",
    "servicios": "services",
    "digitales": "digital"
  },
  "status": {
    "todos": "all",
    "activo": "active",
    "borrador": "draft",
    "archivado": "archived",
    "disponibles": "available",
    "pausados": "paused"
  },
  "publication": {
    "todos": "all",
    "visibles": "published",
    "ocultos": "unpublished",
    "sin-canales": "no-channels"
  },
  "inventory": {
    "todos": "all",
    "con-stock": "in-stock",
    "agotados": "sold-out"
  },
  "sort": {
    "recientes": "newest",
    "antiguos": "oldest",
    "nombre": "name",
    "nombre-desc": "name-desc",
    "clase": "kind",
    "clase-desc": "kind-desc",
    "proveedor-desc": "vendor-desc",
    "actualizados": "updated-desc",
    "actualizados-asc": "updated-asc",
    "proveedor": "vendor"
  }
};

function canonicalValue(key: string, value: string): string {
  if (['columns', 'hideColumns', 'showColumns'].includes(key)) {
    return value.split(',').map(column => Object.hasOwn(legacyColumns, column) ? legacyColumns[column] : column).join(',');
  }
  const aliases = legacyValues[key];
  return aliases && Object.hasOwn(aliases, value) ? aliases[value] : value;
}

export function normalizeProductFilterParams(params: ParamMap): ParamMap {
  const canonical: Record<string, string[]> = Object.create(null);
  for (const key of params.keys) {
    const name = Object.hasOwn(legacyKeys, key) ? legacyKeys[key] : key;
    if (name !== key && params.has(name)) continue;
    canonical[name] = params.getAll(key).map(value => canonicalValue(name, value));
  }
  return convertToParamMap(canonical);
}

export function productFilterUrlMigration(params: ParamMap): Record<string, string | string[] | null> {
  const migrated: Record<string, string | string[] | null> = {};
  const canonical = normalizeProductFilterParams(params);
  for (const [legacy, name] of Object.entries(legacyKeys)) {
    if (!params.has(legacy)) continue;
    migrated[legacy] = null;
    const values = canonical.getAll(name);
    migrated[name] = values.length === 1 ? values[0] : values;
  }
  return migrated;
}
