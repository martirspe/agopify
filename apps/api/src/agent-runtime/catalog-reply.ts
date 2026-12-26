import { truncateCatalogText } from '../catalog/catalog-copy';
import { normalizeText } from './conversation-context';
import type { CatalogProductView } from './sales-agent-tools.service';

/** Keep measurements and percentages readable without changing the stored catalog. */
export function catalogPhrase(value: string): string {
  return value
    .replace(/\s*(?:[|—–·•]|\s-\s)\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function describeProduct(product: CatalogProductView, price = product.priceLabel): string {
  const name = catalogPhrase(product.name);
  const description = truncateCatalogText(product.descriptionShort, 100) ?? '';
  const parts = description.split(/\s*(?:[|—–·•]|\s-\s)\s*|(?<=\d\s?(?:kg|g|ml|l|cm|mm|m))\.\s+/i);
  let measurement = '';
  let composition = '';
  const notes: string[] = [];
  for (const part of parts) {
    const text = catalogPhrase(part)
      .replace(/(\d)\s*%/g, '$1 %')
      .replace(/(\d)\s*(kg|g|ml|l|cm|mm|m)\b/gi, '$1 $2')
      .replace(/\.$/, '');
    if (!text) continue;
    if (/^\d+(?:[.,]\d+)? (?:kg|g|ml|l|cm|mm|m)$/i.test(text) && !measurement) {
      measurement = text;
      continue;
    }
    const origin = /^origen (.+)$/i.exec(text);
    if (origin && normalizeText(name).endsWith(` ${normalizeText(origin[1])}`)) continue;
    const note = text === text.toUpperCase() ? text.toLowerCase() : text;
    const ratio = /^([\p{L} ]*?)(\d+(?:[.,]\d+)? %)(?: de)? ([\p{L}]+)$/iu.exec(note);
    if (ratio && !composition && !/\b(?:off|descuento|rebaja|ahorro|dto)\b/i.test(note)) {
      const [, prefix, amount, ingredient] = ratio;
      const qualifier = prefix.trim().replace(/\s+al$/i, '').split(' ');
      if (normalizeText(name).endsWith(` ${normalizeText(qualifier[0])}`)) qualifier.shift();
      const modifier = qualifier.join(' ');
      composition = modifier ? ` ${modifier} al ${amount} de ${ingredient}` : ` con ${amount} de ${ingredient}`;
      continue;
    }
    notes.push(note);
  }
  const size = measurement && !normalizeText(name).replace(/\s/g, '').includes(normalizeText(measurement).replace(/\s/g, ''))
    ? `, ${measurement}` : '';
  const detail = notes.join('. ');
  const extra = detail ? ` ${detail[0].toUpperCase()}${detail.slice(1)}${/[.!?]$/.test(detail) ? '' : '.'}` : '';
  return `${name}${composition}${size} por ${price}.${extra}`;
}
