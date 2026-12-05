import type { Prisma } from '@prisma/client';

export const catalogContentFields = [
  'name', 'descriptionShort', 'descriptionFull', 'brand', 'categories',
] as const;
export const catalogContentModes = ['preserve', 'source'] as const;
export const catalogFieldModes = ['inherit', 'local', 'source'] as const;
export const catalogFieldActions = [...catalogFieldModes, 'restoreLocal'] as const;

export type CatalogContentField = (typeof catalogContentFields)[number];
export type CatalogContentMode = (typeof catalogContentModes)[number];
export type CatalogFieldMode = (typeof catalogFieldModes)[number];
export type CatalogFieldAction = (typeof catalogFieldActions)[number];

export function jsonObject(value: unknown): Prisma.JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Prisma.JsonObject
    : {};
}

export function catalogContentMode(settings: unknown): CatalogContentMode {
  return jsonObject(settings).catalogContentMode === 'source' ? 'source' : 'preserve';
}

export function followsCatalogSource(mode: Prisma.JsonValue | undefined, defaultMode: CatalogContentMode): boolean {
  return mode === 'source' || (mode !== 'local' && defaultMode === 'source');
}

export function isCatalogFieldManagedBySource(metadata: unknown, settings: unknown, field: CatalogContentField): boolean {
  const record = jsonObject(metadata);
  return Object.hasOwn(jsonObject(record.sourceCopy), field) &&
    followsCatalogSource(jsonObject(record.contentFieldModes)[field], catalogContentMode(settings));
}

export function catalogCopyPatch(field: CatalogContentField, value: Prisma.JsonValue | undefined): Prisma.ProductUpdateInput | null {
  if (field === 'categories') {
    return Array.isArray(value) && value.every(item => typeof item === 'string')
      ? { categories: value }
      : null;
  }
  if (typeof value === 'string' || (value === null && field !== 'name')) return { [field]: value };
  return null;
}
