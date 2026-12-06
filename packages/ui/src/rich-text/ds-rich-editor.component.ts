import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, input, output, viewChild, effect, inject, SecurityContext, signal, computed } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { NgTemplateOutlet } from '@angular/common';
import { DsButtonComponent } from '../button/ds-button.component';
import { DsMenuComponent } from '../menu/ds-menu.component';
import { DsIconComponent } from '../icon/ds-icon.component';
import { DsModalDirective } from '../dialog/ds-modal.directive';
import { isRichTextLink, renderRichText, RICH_HTML_PREFIX } from './ds-rich-text.component';

const blockFormats = [
  { tag: 'p', label: 'Párrafo' },
  { tag: 'h1', label: 'Encabezado 1' },
  { tag: 'h2', label: 'Encabezado 2' },
  { tag: 'h3', label: 'Encabezado 3' },
  { tag: 'h4', label: 'Encabezado 4' },
  { tag: 'h5', label: 'Encabezado 5' },
  { tag: 'h6', label: 'Encabezado 6' },
  { tag: 'blockquote', label: 'Cita en bloque' },
] as const;
const textAlignments = [
  { label: 'Alinear a la izquierda', icon: 'richAlignLeft', command: 'justifyLeft' },
  { label: 'Centrar', icon: 'richAlignCenter', command: 'justifyCenter' },
  { label: 'Alinear a la derecha', icon: 'richAlignRight', command: 'justifyRight' },
] as const;

const tableActions = [
  { label: 'Insertar fila encima', action: 'rowBefore' },
  { label: 'Insertar fila debajo', action: 'rowAfter' },
  { label: 'Insertar columna antes', action: 'columnBefore' },
  { label: 'Insertar columna después', action: 'columnAfter' },
  { label: 'Eliminar fila', action: 'removeRow' },
  { label: 'Eliminar columna', action: 'removeColumn' },
  { label: 'Eliminar tabla', action: 'removeTable' },
] as const;

const plainInlineFormat = { bold: false, italic: false, underline: false };

function escapeCodeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlightCodeText(value: string): string {
  return escapeCodeText(value).replace(/&amp;(#(?:\d+|x[0-9a-f]+)|[a-z][a-z0-9]+);/gi, '<span class="rich-code__entity">&amp;$1;</span>');
}

function highlightTagAttributes(value: string): string {
  const attributePattern = /\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
  let result = '';
  let cursor = 0;
  for (const match of value.matchAll(attributePattern)) {
    const start = match.index ?? cursor;
    result += escapeCodeText(value.slice(cursor, start));
    const token = match[0];
    const whitespace = /^\s+/.exec(token)?.[0] ?? '';
    const attribute = token.slice(whitespace.length);
    const equalsIndex = attribute.indexOf('=');
    result += escapeCodeText(whitespace);
    if (equalsIndex < 0) {
      result += `<span class="rich-code__attribute">${escapeCodeText(attribute)}</span>`;
    } else {
      const name = attribute.slice(0, equalsIndex);
      const assignment = /^(\s*=\s*)(.*)$/.exec(attribute.slice(equalsIndex));
      result += `<span class="rich-code__attribute">${escapeCodeText(name)}</span>`;
      if (assignment) {
        result += `<span class="rich-code__punctuation">${escapeCodeText(assignment[1])}</span>`;
        if (assignment[2]) result += `<span class="rich-code__string">${escapeCodeText(assignment[2])}</span>`;
      }
    }
    cursor = start + token.length;
  }
  return result + escapeCodeText(value.slice(cursor));
}

function highlightHtmlSource(value: string): string {
  const tokenPattern = /<!--[\s\S]*?-->|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*?>/gi;
  const tagPattern = /^<(\/)?([a-z][\w:-]*)([\s\S]*?)(\/?)>$/i;
  let result = '';
  let cursor = 0;
  for (const match of value.matchAll(tokenPattern)) {
    const start = match.index ?? cursor;
    result += highlightCodeText(value.slice(cursor, start));
    const token = match[0];
    if (token.startsWith('<!--')) {
      result += `<span class="rich-code__comment">${escapeCodeText(token)}</span>`;
    } else {
      const parts = tagPattern.exec(token);
      if (!parts) result += escapeCodeText(token);
      else {
        const [, closing, name, attributes, selfClosing] = parts;
        result += `<span class="rich-code__punctuation">&lt;${closing ?? ''}</span>`;
        result += `<span class="rich-code__tag">${escapeCodeText(name)}</span>`;
        result += highlightTagAttributes(attributes);
        result += `<span class="rich-code__punctuation">${selfClosing ? '/' : ''}&gt;</span>`;
      }
    }
    cursor = start + token.length;
  }
  return result + highlightCodeText(value.slice(cursor));
}

@Component({
  selector: 'ds-rich-editor',
  imports: [DsButtonComponent, DsModalDirective, DsMenuComponent, DsIconComponent, NgTemplateOutlet],
  templateUrl: './ds-rich-editor.component.html',
  styleUrl: './ds-rich-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsRichEditorComponent {
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly maxLength = input(5000);
  readonly disabled = input(false);
  readonly valueChange = output<string>();
  readonly generate = output<void>();
  readonly assistantOpen = input(false);
  protected readonly sourceMode = signal(false);
  protected readonly insertKind = signal<'link' | 'image' | 'video' | null>(null);
  protected readonly insertError = signal(false);
  protected readonly imageAlt = signal('');
  protected readonly blockFormats = blockFormats;
  protected readonly activeBlock = signal<(typeof blockFormats)[number]>(blockFormats[0]);
  protected readonly inlineFormat = signal(plainInlineFormat);
  protected readonly insertLabels = { link: 'Insertar enlace', image: 'Insertar imagen', video: 'Insertar video' };
  protected readonly alignments = textAlignments;
  protected readonly activeAlignment = signal<(typeof textAlignments)[number]>(textAlignments[0]);
  protected readonly tableActions = tableActions;
  protected readonly selectedCell = signal<HTMLTableCellElement | null>(null);
  protected readonly choosingTableSize = signal(false);
  protected readonly colorTarget = signal<'foreColor' | 'hiliteColor'>('foreColor');
  protected readonly colorValue = signal('#101010');
  protected readonly hue = signal(0);
  protected readonly colorPoint = computed(() => {
    if (!this.validColor()) return { saturation: 0, brightness: 0 };
    const [red, green, blue] = this.colorChannels(this.colorValue());
    const brightness = Math.max(red, green, blue);
    return {
      saturation: brightness ? (brightness - Math.min(red, green, blue)) / brightness : 0,
      brightness,
    };
  });
  protected readonly validColor = computed(() => /^#[0-9a-f]{6}$/i.test(this.colorValue()));
  private readonly tooltip = viewChild<ElementRef<HTMLElement>>('toolbarTooltip');
  private tooltipTrigger?: HTMLButtonElement;
  protected readonly tableSizes = [1, 2, 3, 4, 5, 6];
  protected readonly colors = [
    { label: 'Negro', value: '#181818' },
    { label: 'Gris', value: '#585858' },
    { label: 'Azul', value: '#2452a5' },
    { label: 'Verde', value: '#16653a' },
    { label: 'Rojo', value: '#a12629' },
    { label: 'Naranja', value: '#eb7100' },
    { label: 'Amarillo', value: '#ffe145' },
    { label: 'Violeta', value: '#7541cc' },
    { label: 'Rosa', value: '#db44a1' },
    { label: 'Blanco', value: '#ffffff' },
  ];
  protected readonly listTools = [
    { label: 'Lista con viñetas', icon: 'list', command: 'insertUnorderedList' },
    { label: 'Lista numerada', icon: 'richListOrdered', command: 'insertOrderedList' },
    { label: 'Reducir sangría', icon: 'richOutdent', command: 'outdent' },
    { label: 'Aumentar sangría', icon: 'richIndent', command: 'indent' },
  ] as const;
  protected readonly tooLong = signal(false);
  private readonly editor = viewChild<ElementRef<HTMLDivElement>>('editor');
  private readonly sourceEditor = viewChild<ElementRef<HTMLTextAreaElement>>('sourceEditor');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly injector = inject(Injector);
  protected readonly sourceDraft = signal('');
  protected readonly highlightedSource = computed(() => highlightHtmlSource(this.sourceDraft()));
  protected readonly sourceLines = computed(() => Array.from(
    { length: this.sourceDraft().split('\n').length },
    (_, index) => index + 1,
  ));
  protected readonly sourceLine = signal(1);
  private lastEmitted: string | undefined;
  private selection?: Range;

  constructor() {
    effect(() => {
      const element = this.editor()?.nativeElement;
      const value = this.value();
      if (element && value !== this.lastEmitted) {
        element.innerHTML = value ? this.clean(renderRichText(value)) : '';
        this.lastEmitted = value;
        this.selection = undefined;
        this.activeBlock.set(blockFormats[0]);
        this.activeAlignment.set(textAlignments[0]);
        this.selectedCell.set(null);
        this.inlineFormat.set(plainInlineFormat);
        this.tooLong.set(false);
      }
    });
  }

  protected clean(html: string): string {
    return this.sanitizer.sanitize(SecurityContext.HTML, html) ?? '';
  }

  protected commit(html: string): void {
    const editor = this.editor()?.nativeElement;
    if (editor && !this.sourceMode()) {
      // Browsers can serialize alignment as inline CSS. Preserve only the semantic value.
      const content = editor.ownerDocument.createElement('template');
      content.innerHTML = html;
      for (const block of content.content.querySelectorAll<HTMLElement>('div[style], p[style], h1[style], h2[style], h3[style], h4[style], h5[style], h6[style], blockquote[style]')) {
        const alignment = block.style.textAlign;
        if (['left', 'center', 'right'].includes(alignment)) block.setAttribute('align', alignment);
      }
      for (const element of content.content.querySelectorAll<HTMLElement>('[style]')) {
        const background = element.style.backgroundColor;
        if (background) element.setAttribute('bgcolor', background);
      }
      html = content.innerHTML;
    }
    const safe = this.clean(html);
    const next = safe ? RICH_HTML_PREFIX + safe : '';
    this.tooLong.set(next.length > this.maxLength());
    this.lastEmitted = next;
    this.valueChange.emit(next);
  }

  protected remember(): void {
    const editor = this.editor()?.nativeElement;
    const selection = editor?.ownerDocument.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      this.selection = selection.getRangeAt(0).cloneRange();
      const node = selection.focusNode;
      const element = node instanceof Element ? node : node?.parentElement;
      const block = element?.closest('p, h1, h2, h3, h4, h5, h6, blockquote');
      const tag = block && editor.contains(block) ? block.localName : 'p';
      this.activeBlock.set(blockFormats.find(format => format.tag === tag) ?? blockFormats[0]);
      const document = editor.ownerDocument;
      const alignment = (element && document.defaultView?.getComputedStyle(element).textAlign) ?? '';
      this.activeAlignment.set(alignment === 'center' ? textAlignments[1] : alignment === 'right' ? textAlignments[2] : textAlignments[0]);
      const cell = element?.closest<HTMLTableCellElement>('td, th');
      this.selectedCell.set(cell && editor.contains(cell) ? cell : null);
      this.inlineFormat.set({
        bold: document.queryCommandState?.('bold') ?? false,
        italic: document.queryCommandState?.('italic') ?? false,
        underline: document.queryCommandState?.('underline') ?? false,
      });
    }
  }

  protected command(command: string, argument?: string): void {
    const editor = this.editor()?.nativeElement;
    if (!editor || this.disabled() || this.sourceMode()) return;
    const savedRange = this.selection;
    editor.focus();
    const selection = editor.ownerDocument.getSelection();
    if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(savedRange);
    }
    const document = editor.ownerDocument;
    if (command === 'foreColor' || command === 'hiliteColor') {
      document.execCommand('styleWithCSS', false, command === 'hiliteColor' ? 'true' : 'false');
    }
    document.execCommand(command, false, argument);
    if (command === 'hiliteColor') document.execCommand('styleWithCSS', false, 'false');
    this.remember();
    this.commit(editor.innerHTML);
  }

  protected paste(event: ClipboardEvent): void {
    event.preventDefault();
    this.remember();
    this.command('insertText', event.clipboardData?.getData('text/plain') ?? '');
  }

  protected openInsert(kind: 'link' | 'image' | 'video'): void {
    this.remember();
    this.insertError.set(false);
    this.imageAlt.set('');
    this.insertKind.set(kind);
  }

  protected insertFromUrl(kind: 'link' | 'image' | 'video', url: string): void {
    url = url.trim();
    if (!isRichTextLink(url) || (kind !== 'link' && !/^https:\/\//i.test(url))) {
      this.insertError.set(true);
      return;
    }
    const document = this.editor()?.nativeElement.ownerDocument;
    if (!document) return;
    this.insertKind.set(null);
    afterNextRender(() => {
      if (kind === 'link' && this.selection && !this.selection.collapsed) {
        this.command('createLink', url);
        return;
      }
      const element = document.createElement(kind === 'link' ? 'a' : kind === 'image' ? 'img' : 'video');
      if (kind === 'link') {
        element.setAttribute('href', url);
        element.textContent = url;
      } else {
        element.setAttribute('src', url);
        if (kind === 'image') element.setAttribute('alt', this.imageAlt().trim());
        else {
          element.setAttribute('controls', '');
          element.setAttribute('preload', 'none');
        }
      }
      this.command('insertHTML', this.clean(element.outerHTML));
    }, { injector: this.injector });
  }

  protected insertTable(rows: number, columns: number): void {
    const cells = '<td><br></td>'.repeat(columns);
    this.command('insertHTML', '<table border="1"><tbody>' + ('<tr>' + cells + '</tr>').repeat(rows) + '</tbody></table><p><br></p>');
  }

  protected selectColorTarget(target: 'foreColor' | 'hiliteColor'): void {
    this.colorTarget.set(target);
    this.setColorValue(target === 'foreColor' ? '#101010' : '#ffe145');
  }

  private colorChannels(value: string): number[] {
    return [1, 3, 5].map(start => parseInt(value.slice(start, start + 2), 16) / 255);
  }

  protected setColorValue(value: string): void {
    this.colorValue.set(value);
    if (!this.validColor()) return;
    const [red, green, blue] = this.colorChannels(value);
    const max = Math.max(red, green, blue);
    const delta = max - Math.min(red, green, blue);
    if (!delta) return;
    const sector = max === red ? (green - blue) / delta : max === green ? 2 + (blue - red) / delta : 4 + (red - green) / delta;
    this.hue.set(Math.round((sector * 60 + 360) % 360));
  }

  protected pickColor(event: PointerEvent): void {
    const surface = event.currentTarget as HTMLElement;
    if (event.type === 'pointerdown') surface.setPointerCapture(event.pointerId);
    else if (!surface.hasPointerCapture(event.pointerId)) return;
    const rect = surface.getBoundingClientRect();
    const saturation = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const brightness = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    this.setColorPoint(this.hue(), saturation, brightness);
  }

  protected setHue(hue: number): void {
    const { saturation, brightness } = this.colorPoint();
    this.setColorPoint(hue, saturation, brightness);
  }

  private setColorPoint(hue: number, saturation: number, brightness: number): void {
    this.hue.set(hue);
    const hex = [5, 3, 1].map(channel => {
      const sector = (channel + hue / 60) % 6;
      const value = brightness * (1 - saturation * Math.max(0, Math.min(sector, 4 - sector, 1)));
      return Math.round(255 * value).toString(16).padStart(2, '0');
    }).join('');
    this.colorValue.set('#' + hex);
  }

  protected applyHexColor(menu: DsMenuComponent): void {
    if (!this.validColor()) return;
    menu.close(false);
    this.command(this.colorTarget(), this.colorValue());
  }

  protected chooseTableSize(): void {
    this.choosingTableSize.set(true);
    afterNextRender(() => {
      this.editor()?.nativeElement.parentElement?.querySelector<HTMLSelectElement>('.ds-menu-panel:popover-open select')?.focus();
    }, { injector: this.injector });
  }

  protected showToolbarTooltip(event: Event): void {
    const trigger = (event.target as HTMLElement).closest<HTMLButtonElement>('button.rich-tool, button.ds-menu-trigger');
    const tooltip = this.tooltip()?.nativeElement;
    if (!trigger || !tooltip || trigger.disabled || trigger.getAttribute('aria-expanded') === 'true') return;
    if (event.type === 'focusin' && !trigger.matches(':focus-visible')) return;
    const label = trigger.getAttribute('aria-label');
    if (!label) return;
    this.tooltipTrigger = trigger;
    tooltip.textContent = label;
    if (!tooltip.matches(':popover-open')) tooltip.showPopover();
    const target = trigger.getBoundingClientRect();
    const bubble = tooltip.getBoundingClientRect();
    const viewport = trigger.ownerDocument.documentElement;
    const gap = 8;
    const left = Math.max(gap, Math.min(target.x + (target.width - bubble.width) / 2, viewport.clientWidth - bubble.width - gap));
    const top = target.top - bubble.height - gap;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top >= gap ? top : target.bottom + gap}px`;
  }

  protected leaveToolbarTooltip(event: FocusEvent | PointerEvent): void {
    if (this.tooltipTrigger?.contains(event.relatedTarget as Node | null)) return;
    this.hideToolbarTooltip();
  }

  protected hideToolbarTooltip(): void {
    const tooltip = this.tooltip()?.nativeElement;
    if (tooltip?.matches(':popover-open')) tooltip.hidePopover();
    this.tooltipTrigger = undefined;
  }

  protected canEditTable(action: (typeof tableActions)[number]['action']): boolean {
    const table = this.selectedCell()?.closest('table');
    return !!table && (action === 'removeTable' || !table.querySelector('[rowspan]:not([rowspan="1"]), [colspan]:not([colspan="1"])'));
  }

  protected editTable(action: (typeof tableActions)[number]['action']): void {
    const editor = this.editor()?.nativeElement;
    const cell = this.selectedCell();
    const row = cell?.parentElement as HTMLTableRowElement | null;
    const table = cell?.closest('table');
    if (!editor || !cell || !row || !table || !editor.contains(table) || !this.canEditTable(action)) return;

    const column = cell.cellIndex;
    const rowIndex = row.rowIndex;
    const replacement = table.cloneNode(true) as HTMLTableElement;
    const replacementRow = replacement.rows[rowIndex];
    switch (action) {
      case 'rowBefore':
      case 'rowAfter': {
        const newRow = replacement.insertRow(rowIndex + Number(action === 'rowAfter'));
        for (const existing of Array.from(row.cells)) {
          const newCell = editor.ownerDocument.createElement(existing.localName);
          newCell.append(editor.ownerDocument.createElement('br'));
          newRow.append(newCell);
        }
        break;
      }
      case 'columnBefore':
      case 'columnAfter':
        for (const targetRow of Array.from(replacement.rows)) {
          const index = column + Number(action === 'columnAfter');
          const newCell = editor.ownerDocument.createElement(targetRow.cells[column]?.localName ?? 'td');
          newCell.append(editor.ownerDocument.createElement('br'));
          targetRow.insertBefore(newCell, targetRow.cells[index] ?? null);
        }
        break;
      case 'removeRow':
        replacementRow.remove();
        break;
      case 'removeColumn':
        for (const targetRow of Array.from(replacement.rows)) targetRow.cells[column]?.remove();
        break;
      case 'removeTable':
        replacement.replaceChildren();
        break;
    }

    const range = editor.ownerDocument.createRange();
    range.selectNode(table);
    this.selection = range;
    const hasCells = Array.from(replacement.rows).some(targetRow => targetRow.cells.length);
    this.command('insertHTML', hasCells ? replacement.outerHTML : '<p><br></p>');
    this.selectedCell.set(null);
  }

  protected toggleSource(): void {
    const opening = !this.sourceMode();
    if (opening) {
      const value = this.value();
      // The sanitized serialization escapes LF. Restore physical lines in the editor.
      this.sourceDraft.set(value ? this.clean(renderRichText(value)).replaceAll('&#10;', '\n') : '');
      this.sourceLine.set(1);
    }
    this.selection = undefined;
    this.lastEmitted = undefined;
    this.sourceMode.set(opening);
    afterNextRender(() => {
      const field = opening ? this.sourceEditor() : this.editor();
      field?.nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  protected updateSource(value: string): void {
    this.sourceDraft.set(value);
    this.commit(value);
  }

  protected trackSourceLine(textarea: HTMLTextAreaElement): void {
    const cursor = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd;
    this.sourceLine.set(textarea.value.slice(0, cursor).split('\n').length);
  }

  protected syncSourceScroll(textarea: HTMLTextAreaElement): void {
    const frame = textarea.closest<HTMLElement>('.rich-code-editor');
    frame?.style.setProperty('--rich-source-scroll-top', `${textarea.scrollTop}px`);
    frame?.style.setProperty('--rich-source-scroll-left', `${textarea.scrollLeft}px`);
  }
}
