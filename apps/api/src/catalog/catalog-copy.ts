import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

const hiddenElements = new Set([
  'script',
  'style',
  'template',
  'noscript',
  'iframe',
  'object',
  'svg',
  'math',
]);
const blockElements = new Set([
  'address',
  'article',
  'blockquote',
  'dd',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'tr',
  'ul',
]);
const markup = /<!--|<!doctype\b|<\/?[a-z][\w:-]*(?:\s[^<>]*|\s*\/?)>/i;
const unfinishedTag =
  /<\/?(?:p|div|span|br|strong|em|b|i|ul|ol|li|a)(?:\s[^<>]*)?$/i;
const entity = /&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/i;
const wordpressShortcode =
  /\[\/?(?:caption|gallery|embed|audio|video|playlist|vc_[\w-]+|et_pb_[\w-]+)(?=[\s/\]])[^\]\n]*\]/gi;
const sentences = new Intl.Segmenter('es', { granularity: 'sentence' });

function extractText(value: string, collapseWhitespace: boolean): string {
  const parts: string[] = [];
  const pending: Array<DefaultTreeAdapterTypes.ChildNode | string> =
    parseFragment(value).childNodes.reverse();
  while (pending.length) {
    const node = pending.pop()!;
    if (typeof node === 'string') {
      parts.push(node);
    } else if ('value' in node) {
      parts.push(
        collapseWhitespace ? node.value.replace(/\s+/g, ' ') : node.value,
      );
    } else if ('tagName' in node && !hiddenElements.has(node.tagName)) {
      const tag = node.tagName;
      const separator = blockElements.has(tag) ? '\n\n' : '';
      parts.push(tag === 'li' ? '\n• ' : tag === 'br' ? '\n' : separator);
      pending.push(tag === 'td' || tag === 'th' ? ' ' : separator);
      for (let index = node.childNodes.length - 1; index >= 0; index--) {
        pending.push(node.childNodes[index]);
      }
    }
  }
  return parts.join('');
}

export function cleanCatalogText(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  // Decode escaped HTML as well as the tags sent directly by commerce platforms.
  let text = value;
  for (let pass = 0; pass < 3; pass++) {
    const hasMarkup = markup.test(text) || unfinishedTag.test(text);
    if (!hasMarkup && !entity.test(text)) break;
    const next = extractText(
      hasMarkup ? text : text.replace(/</g, '&lt;'),
      hasMarkup,
    );
    if (next === text) break;
    text = next;
  }
  return (
    text
      .replace(wordpressShortcode, ' ')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() || null
  );
}

export function cleanCatalogLabel(
  value: string | null | undefined,
): string | null {
  return cleanCatalogText(value)?.replace(/\s+/g, ' ') ?? null;
}

export function truncateCatalogText(
  value: string | null,
  max: number,
): string | null {
  if (!value || value.length <= max) return value;
  const complete = [...sentences.segment(value)].findLast(
    ({ index, segment }) => index + segment.length <= max,
  );
  if (complete)
    return value.slice(0, complete.index + complete.segment.length).trimEnd();
  const prefix = value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '');
  const boundary = /\s/.test(value[prefix.length])
    ? -1
    : prefix.search(/\s+\S*$/);
  return (boundary > 0 ? prefix.slice(0, boundary) : prefix).trimEnd() + '…';
}

export function catalogShortDescription(
  short: string | null,
  full: string | null,
): string | null {
  const explicit = short?.replace(/\s+/g, ' ').trim();
  const fallback = full?.split('\n').find(Boolean)?.replace(/^•\s+/, '');
  const firstSentence =
    fallback &&
    sentences.segment(fallback)[Symbol.iterator]().next().value?.segment;
  return truncateCatalogText(explicit || firstSentence?.trim() || null, 280);
}
