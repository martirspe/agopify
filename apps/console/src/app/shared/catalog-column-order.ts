export function orderCatalogColumns<T extends { id: string }>(options: readonly T[], value: string | null): T[] {
  const order = new Set([...(value ?? '').split(','), ...options.map(option => option.id)]);
  return Array.from(order).flatMap(id => options.filter(option => option.id === id));
}

export function moveCatalogColumn(
  options: readonly { id: string }[],
  defaults: readonly { id: string }[],
  move: { source: string; target: string },
): string | null | undefined {
  const order = options.map(option => option.id);
  const from = order.indexOf(move.source);
  const to = order.indexOf(move.target);
  if (from < 0 || to < 0 || from === to) return undefined;
  order.splice(from, 1);
  order.splice(to, 0, move.source);
  return order.every((id, index) => id === defaults[index].id) ? null : order.join(',');
}
