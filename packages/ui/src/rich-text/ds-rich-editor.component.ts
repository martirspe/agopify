import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, input, output, viewChild, effect, inject, SecurityContext, signal } from '@angular/core';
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
  protected readonly insertLabels = { link: 'Insertar enlace', image: 'Insertar imagen', video: 'Insertar video' };
  protected readonly colors = [
    { label: 'Negro', value: '#181818' },
    { label: 'Gris', value: '#585858' },
    { label: 'Azul', value: '#2452a5' },
    { label: 'Verde', value: '#16653a' },
    { label: 'Rojo', value: '#a12629' },
  ];
  protected readonly listTools = [
    { label: 'Lista con viñetas', icon: 'list', command: 'insertUnorderedList' },
    { label: 'Lista numerada', icon: 'richListOrdered', command: 'insertOrderedList' },
    { label: 'Reducir sangría', icon: 'richOutdent', command: 'outdent' },
    { label: 'Aumentar sangría', icon: 'richIndent', command: 'indent' },
  ] as const;
  protected readonly tooLong = signal(false);
  private readonly editor = viewChild<ElementRef<HTMLDivElement>>('editor');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly injector = inject(Injector);
  protected readonly sourceDraft = signal('');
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
    }
  }

  protected command(command: string, argument?: string): void {
    const editor = this.editor()?.nativeElement;
    if (!editor || this.disabled() || this.sourceMode()) return;
    editor.focus();
    const selection = editor.ownerDocument.getSelection();
    if (this.selection && editor.contains(this.selection.commonAncestorContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(this.selection);
    }
    const document = editor.ownerDocument;
    if (command === 'foreColor') document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(command, false, argument);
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

  protected insertTable(columns: number): void {
    const cells = '<td><br></td>'.repeat(columns);
    this.command('insertHTML', '<table border="1"><tbody>' + ('<tr>' + cells + '</tr>').repeat(2) + '</tbody></table><p><br></p>');
  }

  protected toggleSource(): void {
    const opening = !this.sourceMode();
    if (opening) {
      const value = this.value();
      this.sourceDraft.set(value ? this.clean(renderRichText(value)) : '');
    }
    this.selection = undefined;
    this.lastEmitted = undefined;
    this.sourceMode.set(opening);
  }

  protected updateSource(value: string): void {
    this.sourceDraft.set(value);
    this.commit(value);
  }
}
