import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export const RICH_HTML_PREFIX = '<!--agopify:html-->';
export const RICH_TEXT_PREFIX = '<!--agopify:rich-text-->';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isRichTextLink(value: string): boolean {
  return /^(?:https?:\/\/[^/]|mailto:[^\s@]+@|tel:\+?\d|\/(?!\/))/i.test(value)
    && !/[\s\u0000-\u001f\u007f\\()]/.test(value);
}

function inlineFormat(value: string): string {
  const pattern = /\[([^\]\n]+)\]\(([^)\n]+)\)|\*\*([^*\n]+)\*\*|_([^_\n]+)_|~~([^~\n]+)~~/g;
  let html = '';
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    const [token, label, url, bold, italic, strike] = match;
    html += escapeHtml(value.slice(cursor, match.index));
    if (label && isRichTextLink(url)) {
      html += '<a href="' + escapeHtml(url).replace(/"/g, '&quot;') + '">' + escapeHtml(label) + '</a>';
    } else if (bold) html += '<strong>' + escapeHtml(bold) + '</strong>';
    else if (italic) html += '<em>' + escapeHtml(italic) + '</em>';
    else if (strike) html += '<s>' + escapeHtml(strike) + '</s>';
    else html += escapeHtml(token);
    cursor = match.index + token.length;
  }
  return html + escapeHtml(value.slice(cursor));
}

export function renderRichText(value: string): string {
  if (value.startsWith(RICH_HTML_PREFIX)) return value.slice(RICH_HTML_PREFIX.length);
  if (!value.startsWith(RICH_TEXT_PREFIX)) {
    return '<p>' + escapeHtml(value).replace(/\r?\n/g, '<br>') + '</p>';
  }
  const lines = value.slice(RICH_TEXT_PREFIX.length).split(/\r?\n/);
  const blocks: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  for (const line of lines) {
    const bullet = /^- (.+)$/.exec(line);
    const number = /^\d+\. (.+)$/.exec(line);
    const nextList = bullet ? 'ul' : number ? 'ol' : null;
    if (nextList !== list) {
      if (list) blocks.push('</' + list + '>');
      if (nextList) blocks.push('<' + nextList + '>');
      list = nextList;
    }
    if (bullet || number) blocks.push('<li>' + inlineFormat((bullet ?? number)![1]) + '</li>');
    else if (line.startsWith('## ')) blocks.push('<h3>' + inlineFormat(line.slice(3)) + '</h3>');
    else if (line.trim()) blocks.push('<p>' + inlineFormat(line) + '</p>');
  }
  if (list) blocks.push('</' + list + '>');
  return blocks.join('');
}

@Component({
  selector: 'ds-rich-text',
  template: '<div [innerHTML]="html()"></div>',
  styles: [
    ':host { display: block; overflow-wrap: anywhere; }',
    ':host ::ng-deep [bgcolor] { background-color: attr(bgcolor type(<color>), revert); }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsRichTextComponent {
  readonly value = input<string | null | undefined>();
  protected readonly html = computed(() => renderRichText(this.value() ?? ''));
}
