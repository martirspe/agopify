import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DsBannerComponent, DsSelectComponent, DsEmptyStateComponent, DsButtonComponent, DsConfirmService, DsFormSectionComponent } from '@agopify/ui';
import {
  MarketingApiService,
  type WhatsAppDraftButton,
  type WhatsAppMediaHeader,
  type WhatsAppDraftVariableExample,
  type WhatsAppDraftVariableBinding,
  type WhatsAppTemplateDraft,
  type WhatsAppTemplateDraftContent,
  type WhatsAppTemplateValidation,
} from '../../core/api/marketing-api.service';
import { commercialTemplateLibrary } from './marketing-template-library';
import { copywriterCases, proposeCopy } from './ago-copywriter';

const emptyDraft: WhatsAppTemplateDraftContent = {
  name: '', language: 'es', requestedCategory: 'MARKETING', body: '', header: '', footer: '',
};

const variablePattern = /^(?:[1-9]\d{0,5}|[a-z][a-z0-9_]{0,63})$/;
const bindingSources: Readonly<Record<WhatsAppDraftVariableBinding['source'], string>> = {
  CUSTOMER_NAME: 'Nombre del cliente',
  PRODUCT_NAME: 'Nombre del producto',
  ORDER_CODE: 'Código del pedido',
  ORDER_TOTAL: 'Total del pedido',
  CART_QUANTITY: 'Unidades en el carrito',
  PAYMENT_AMOUNT: 'Importe del pago',
  SHIPMENT_TRACKING_CODE: 'Código de seguimiento',
  DISCOUNT_CODE: 'Cupón aplicado al pedido',
  STORE_NAME: 'Nombre del comercio',
  PRODUCT_METAFIELD: 'Metacampo del producto',
};

@Component({
  selector: 'app-marketing-template-drafts',
  imports: [DsBannerComponent, DsSelectComponent, DsEmptyStateComponent, DsButtonComponent, DsFormSectionComponent, ReactiveFormsModule],
  templateUrl: './marketing-template-drafts.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingTemplateDraftsComponent {
  private readonly api = inject(MarketingApiService);
  private readonly confirm = inject(DsConfirmService);
  private readonly forms = inject(FormBuilder).nonNullable;
  protected readonly drafts = signal<WhatsAppTemplateDraft[] | null>(null);
  protected readonly operation = signal<'loading' | 'saving' | 'removing' | 'validating' | null>(null);
  protected readonly validation = signal<{ id: string; result: WhatsAppTemplateValidation } | null>(null);
  protected readonly issueSeverity = { ERROR: 'Error', WARNING: 'Advertencia', RECOMMENDATION: 'Recomendación' };
  protected readonly issueField = {
    requestedCategory: 'Categoría', header: 'Encabezado', body: 'Cuerpo',
    footer: 'Pie', buttons: 'Botones', variableExamples: 'Variables y ejemplos',
    otpButtonText: 'Botón de copia', otpExpirationMinutes: 'Caducidad del código',
  };
  private readonly issueMessages: Readonly<Record<string, string>> = {
    OTP_BUTTON_TEXT_INVALID: 'Escribe una etiqueta de hasta 25 caracteres, sin variables.',
    OTP_EXPIRATION_INVALID: 'Indica entre 1 y 90 minutos.',
    OTP_COMPONENT_UNSUPPORTED: 'Retira este contenido del borrador de autenticación.',
    BODY_REQUIRED: 'Escribe el cuerpo de la plantilla.',
    PLACEHOLDERS_UNSUPPORTED: 'Retira los marcadores de variables de este campo.',
    INVALID_PLACEHOLDER: 'Usa marcadores como {{1}} o {{nombre}}, sin espacios interiores.',
    HEADER_VARIABLE_LIMIT: 'Usa como máximo una variable en el encabezado de texto.',
    POSITIONAL_SEQUENCE: 'Numera las variables en orden a partir de 1, sin saltos.',
    PLACEHOLDER_AT_EDGE: 'Agrega texto antes o después de la variable en el extremo.',
    MIXED_PARAMETER_FORMAT: 'Usa solo variables numeradas o solo variables con nombre.',
    MISSING_VARIABLE_EXAMPLES: 'Añade un ejemplo para cada variable usada.',
    UNUSED_VARIABLE_EXAMPLES: 'Retira los ejemplos de variables que no aparecen en la plantilla.',
  };
  protected readonly error = signal('');
  protected readonly feedback = signal('');
  protected readonly mediaHeaderLabels = { IMAGE: 'Imagen', VIDEO: 'Vídeo', DOCUMENT: 'Documento' };
  protected readonly bindingOptions = Object.entries(bindingSources);
  protected readonly bindingLabels = bindingSources;
  protected readonly library = commercialTemplateLibrary;
  protected readonly librarySelection = signal<(typeof commercialTemplateLibrary)[number] | null>(null);
  protected readonly copywriterCases = copywriterCases;
  protected readonly copywriterOpen = signal(false);
  protected readonly copyProposal = signal<ReturnType<typeof proposeCopy>>(null);
  protected readonly copyError = signal('');
  protected readonly copyCta = signal('');
  protected readonly categoryLabels = { MARKETING: 'Marketing', UTILITY: 'Utilidad', AUTHENTICATION: 'Autenticación' };
  protected readonly editing = signal<WhatsAppTemplateDraft | 'new' | null>(null);
  protected readonly form = this.forms.group({
    name: [emptyDraft.name, [Validators.required, Validators.pattern(/^[a-z0-9_]{1,512}$/)]],
    language: [emptyDraft.language, [Validators.required, Validators.pattern(/^[a-z]{2,3}(?:_[A-Z]{2})?$/)]],
    requestedCategory: [emptyDraft.requestedCategory],
    body: [emptyDraft.body, Validators.maxLength(1024)],
    header: ['', Validators.maxLength(60)],
    headerFormat: this.forms.control<WhatsAppMediaHeader | 'TEXT'>('TEXT'),
    footer: ['', Validators.maxLength(60)],
    otpButtonText: ['Copiar código'],
    otpExpirationMinutes: this.forms.control<number | null>(10),
    buttons: this.forms.array<ReturnType<MarketingTemplateDraftsComponent['buttonGroup']>>([]),
    variableExamples: this.forms.array<ReturnType<MarketingTemplateDraftsComponent['exampleGroup']>>([]),
    variableBindings: this.forms.array<ReturnType<MarketingTemplateDraftsComponent['bindingGroup']>>([]),
  });
  protected readonly preview = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected async load() {
    if (this.operation()) return;
    this.operation.set('loading');
    this.validation.set(null);
    this.error.set('');
    this.feedback.set('');
    try {
      this.drafts.set(await this.api.templateDrafts());
    } catch {
      this.error.set('No pudimos cargar los borradores. Inténtalo de nuevo.');
    } finally {
      this.operation.set(null);
    }
  }

  protected edit(draft?: WhatsAppTemplateDraft) {
    this.copywriterOpen.set(false);
    this.clearCopyProposal();
    this.librarySelection.set(null);
    this.validation.set(null);
    this.error.set('');
    this.feedback.set('');
    this.resetForm(draft ?? emptyDraft);
    this.editing.set(draft ?? 'new');
  }

  protected cancel() {
    this.editing.set(null);
    this.error.set('');
  }

  protected duplicate(draft: WhatsAppTemplateDraft) {
    this.edit();
    this.resetForm({ ...draft, name: `${draft.name.slice(0, 506)}_copia` });
  }

  protected selectLibraryTemplate(name: string) {
    this.librarySelection.set(this.library.find(item => item.draft.name === name) ?? null);
  }

  protected useLibraryTemplate(content: WhatsAppTemplateDraftContent) {
    if (this.operation()) return;
    this.edit();
    this.resetForm(content);
  }

  protected clearCopyProposal() {
    this.copyProposal.set(null);
    this.copyError.set('');
    this.copyCta.set('');
  }

  protected prepareCopy(useCase: string, detail: string, includeCustomerName: boolean) {
    this.clearCopyProposal();
    const proposal = proposeCopy(useCase, detail, includeCustomerName);
    if (!proposal) {
      this.copyError.set('Usa hasta 240 caracteres y agrega las variables desde el editor.');
      return;
    }
    this.copyProposal.set(proposal);
  }

  protected useCopy(variant: WhatsAppTemplateDraftContent) {
    const proposal = this.copyProposal();
    if (this.editing() || this.operation() || !proposal?.variants.includes(variant)) return;
    const cta = this.copyCta();
    this.useLibraryTemplate({
      ...variant,
      buttons: proposal.callsToAction.includes(cta) ? [{ type: 'QUICK_REPLY', text: cta }] : [],
    });
  }

  protected issueMessage(code: string) {
    return Object.hasOwn(this.issueMessages, code)
      ? this.issueMessages[code]
      : 'Revisa el contenido de este campo.';
  }

  protected async validate(draft: WhatsAppTemplateDraft) {
    if (this.operation()) return;
    this.operation.set('validating');
    this.validation.set(null);
    this.error.set('');
    this.feedback.set('');
    try {
      const result = await this.api.validateTemplateDraft(draft.id);
      if (result.revision === draft.revision) {
        this.validation.set({ id: draft.id, result });
      } else {
        this.error.set('El borrador cambió. Actualiza la lista para validar la revisión más reciente.');
      }
    } catch {
      this.error.set('No pudimos validar el borrador. Actualiza la lista o inténtalo de nuevo.');
    } finally {
      this.operation.set(null);
    }
  }

  protected addButton() {
    this.form.controls.buttons.push(this.buttonGroup({ type: 'QUICK_REPLY', text: '' }));
  }

  protected addExample() {
    this.form.controls.variableExamples.push(this.exampleGroup({ variable: '', value: '' }));
  }

  protected addBinding() {
    this.form.controls.variableBindings.push(this.bindingGroup({ variable: '', source: 'STORE_NAME' }));
  }

  protected previewText(text: string | undefined, examples: Partial<WhatsAppDraftVariableExample>[] | undefined) {
    const values = new Map(examples?.map(example => [example.variable, example.value]));
    return text?.replace(/\{\{\s*([a-z][a-z0-9_]*|[1-9]\d*)\s*\}\}/g,
      (marker: string, key: string) => {
        const value = values.get(key);
        return value?.trim() ? value : marker;
      });
  }

  private resetForm(draft: WhatsAppTemplateDraftContent) {
    this.form.setControl('buttons', this.forms.array((draft.buttons ?? []).map(button => this.buttonGroup(button))));
    this.form.setControl('variableExamples', this.forms.array((draft.variableExamples ?? []).map(example => this.exampleGroup(example))));
    this.form.setControl('variableBindings', this.forms.array((draft.variableBindings ?? []).map(binding => this.bindingGroup(binding))));
    this.form.reset({ ...draft, header: draft.header ?? '', headerFormat: draft.mediaHeader ?? 'TEXT', footer: draft.footer ?? '',
      otpButtonText: draft.otpButtonText ?? 'Copiar código', otpExpirationMinutes: draft.otpExpirationMinutes ?? 10 });
  }

  private buttonGroup(button: WhatsAppDraftButton) {
    return this.forms.group({
      type: [button.type],
      text: [button.text, [Validators.required, Validators.maxLength(25)]],
      destination: [button.destination ?? '', Validators.maxLength(2000)],
      exampleSuffix: [button.exampleSuffix ?? ''],
    });
  }

  private exampleGroup(example: WhatsAppDraftVariableExample) {
    return this.forms.group({
      variable: [example.variable, [Validators.required, Validators.pattern(variablePattern)]],
      value: [example.value, [Validators.required, Validators.maxLength(128)]],
    });
  }

  private bindingGroup(binding: WhatsAppDraftVariableBinding) {
    return this.forms.group({
      variable: [binding.variable, [Validators.required, Validators.pattern(variablePattern)]],
      source: [binding.source],
      key: [binding.key ?? '', Validators.maxLength(64)],
      namespace: [binding.namespace ?? '', Validators.maxLength(64)],
    });
  }

  protected async remove(draft: WhatsAppTemplateDraft) {
    if (this.operation() || !await this.confirm.confirm({
      title: 'Eliminar borrador',
      message: 'Se eliminará de forma permanente el borrador seleccionado.',
      confirmLabel: 'Eliminar borrador',
      tone: 'danger',
    }) || this.operation()) return;
    this.operation.set('removing');
    this.error.set('');
    this.feedback.set('');
    try {
      await this.api.removeTemplateDraft(draft);
      this.drafts.update(drafts => drafts?.filter(item => item.id !== draft.id) ?? []);
      this.feedback.set('Borrador eliminado.');
    } catch (error) {
      this.error.set(error instanceof HttpErrorResponse && [404, 409].includes(error.status)
        ? 'Actualiza la lista para consultar el estado del borrador.'
        : 'No pudimos eliminar el borrador. Inténtalo de nuevo.');
    } finally {
      this.operation.set(null);
    }
  }

  protected async save() {
    const current = this.editing();
    if (!current || this.operation()) return;
    const content = this.form.getRawValue();
    const authentication = content.requestedCategory === 'AUTHENTICATION';
    if (authentication && (!content.otpButtonText.trim() || /[{}\r\n\0]/u.test(content.otpButtonText) ||
      content.otpExpirationMinutes === null || !Number.isInteger(content.otpExpirationMinutes) ||
      content.otpExpirationMinutes < 1 || content.otpExpirationMinutes > 90)) {
      this.error.set('Escribe una etiqueta sin variables y elige una caducidad de 1 a 90 minutos enteros.');
      return;
    }
    const invalidTextContent = this.form.invalid || content.variableBindings.some(binding =>
      binding.source === 'PRODUCT_METAFIELD' && !/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/i.test(binding.key.trim()),
    );
    if (this.form.controls.name.invalid || this.form.controls.language.invalid ||
      (!authentication && invalidTextContent)) {
      this.form.markAllAsTouched();
      this.error.set('Revisa los campos obligatorios, los ejemplos y las claves de los vínculos.');
      return;
    }
    this.operation.set('saving');
    this.error.set('');
    try {
      const buttons = content.buttons.map(({ type, text, destination, exampleSuffix }) => ({
        type, text: text.trim(), ...(type !== 'QUICK_REPLY' && { destination: destination.trim() }),
        ...(type === 'URL_DYNAMIC' && { exampleSuffix: exampleSuffix.trim() }),
      }));
      const variableBindings = content.variableBindings.map(({ variable, source, key, namespace }) => ({
        variable,
        source,
        ...(source === 'PRODUCT_METAFIELD' && {
          key: key.trim(), ...(namespace.trim() && { namespace: namespace.trim() }),
        }),
      }));
      const { headerFormat, header, otpButtonText, otpExpirationMinutes, ...draft } = content;
      const saved = await this.api.saveTemplateDraft({
        ...draft,
        header: headerFormat === 'TEXT' ? header : null,
        mediaHeader: headerFormat === 'TEXT' ? null : headerFormat,
        buttons, variableBindings,
        ...(authentication && {
          otpButtonText: otpButtonText.trim(), otpExpirationMinutes,
          header: null, mediaHeader: null, body: '', footer: null,
          buttons: [], variableExamples: [], variableBindings: [],
        }),
      }, current === 'new' ? undefined : current);
      this.drafts.update(drafts => [saved, ...(drafts ?? []).filter(draft => draft.id !== saved.id)]);
      this.editing.set(null);
      this.feedback.set('Borrador guardado.');
    } catch (error) {
      const details: unknown = error instanceof HttpErrorResponse && [400, 409].includes(error.status)
        ? error.error
        : null;
      const message = details && typeof details === 'object' && 'message' in details ? details.message : null;
      this.error.set(typeof message === 'string' ? message : 'No pudimos guardar el borrador. Inténtalo de nuevo.');
    } finally {
      this.operation.set(null);
    }
  }
}
