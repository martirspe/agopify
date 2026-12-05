import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  DsNotifyDirective,
  DsBannerComponent,
  DsButtonComponent,
  DsDisclosureComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
  DsPageFrameComponent,
  DsPageHeaderComponent,
  DsSelectComponent,
  DsToastComponent,
  DsToastService,
} from '@agopify/ui';
import {
  KnowledgeApiService,
  KnowledgeFaqDto,
  KnowledgePolicyCatalogDto,
  KnowledgeTopic,
} from '../../core/api/knowledge-api.service';

@Component({
  selector: 'app-knowledge-page',
  standalone: true,
  providers: [DsToastService],
  imports: [
    DsNotifyDirective,
    DsBannerComponent,
    DsButtonComponent,
    DsDisclosureComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
    DsPageFrameComponent,
    DsPageHeaderComponent,
    DsSelectComponent,
    DsToastComponent,
  ],
  templateUrl: './knowledge.page.html',
  styleUrl: './knowledge.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KnowledgePage {
  private readonly notifications = inject(DsToastService);
  private readonly knowledgeApi = inject(KnowledgeApiService);
  private readonly injector = inject(Injector);

  readonly loading = signal(true);
  readonly faqs = signal<KnowledgeFaqDto[]>([]);
  readonly knowledgeBusy = signal(false);
  readonly knowledgeFailed = signal(false);
  readonly knowledgeError = signal<string | null>(null);
  readonly importDraft = signal('');
  readonly faqQuestion = signal('');
  readonly faqAnswer = signal('');
  readonly faqTopic = signal<KnowledgeTopic>('GENERAL');
  readonly knowledgeFilter = signal<KnowledgeTopic | 'ALL'>('ALL');
  readonly policyCatalog = signal<KnowledgePolicyCatalogDto | null>(null);
  readonly faqEdit = signal<Pick<KnowledgeFaqDto, 'id' | 'question' | 'answer' | 'topic'> | null>(null);
  readonly faqEditError = signal<string | null>(null);
  private readonly faqEditQuestion = viewChild<ElementRef<HTMLInputElement>>('faqEditQuestion');

  readonly publishedFaqCount = computed(
    () =>
      this.faqs().filter(
        (item) => item.isPublished && item.reviewStatus === 'APPROVED',
      ).length,
  );

  readonly draftFaqCount = computed(
    () => this.faqs().filter((item) => item.reviewStatus === 'DRAFT').length,
  );


  readonly filteredFaqs = computed(() => {
    const filter = this.knowledgeFilter();
    const list = this.faqs();
    return filter === 'ALL' ? list : list.filter((item) => item.topic === filter);
  });

  readonly knowledgeTopics = computed(() => {
    const fromApi = this.policyCatalog()?.topics;
    if (fromApi?.length) return fromApi;
    return [
      { id: 'GENERAL' as const, label: 'General', hint: '' },
      { id: 'SHIPPING' as const, label: 'Envíos', hint: '' },
      { id: 'RETURNS' as const, label: 'Cambios y devoluciones', hint: '' },
      { id: 'PAYMENTS' as const, label: 'Pagos', hint: '' },
      { id: 'HOURS' as const, label: 'Horarios', hint: '' },
      { id: 'ABOUT' as const, label: 'Sobre el negocio', hint: '' },
    ];
  });

  readonly missingPolicyTopics = computed(() => {
    const catalog = this.policyCatalog();
    if (!catalog) return [];
    const covered = new Set(
      this.faqs()
        .filter((item) => item.isPublished && item.reviewStatus === 'APPROVED')
        .map((item) => item.topic),
    );
    return catalog.topics.filter(
      (topic) => topic.id !== 'GENERAL' && !covered.has(topic.id),
    );
  });

  readonly missingPolicyLabels = computed(() =>
    this.missingPolicyTopics()
      .map((topic) => topic.label)
      .join(', '),
  );

  constructor() {
    void this.loadKnowledge();
  }

  async loadKnowledge(): Promise<void> {
    if (this.knowledgeBusy()) return;
    this.knowledgeBusy.set(true);
    try {
      const [faqs, catalog] = await Promise.all([
        this.knowledgeApi.listFaqs(),
        this.knowledgeApi.getPolicyCatalog().catch(() => null),
      ]);
      this.faqs.set(faqs);
      this.policyCatalog.set(catalog);
      this.knowledgeFailed.set(false);
    } catch {
      this.knowledgeFailed.set(true);
    } finally {
      this.loading.set(false);
      this.knowledgeBusy.set(false);
    }
  }

  onFaqQuestion(value: string): void {
    this.faqQuestion.set(value);
  }

  onFaqTopic(value: string): void {
    if (
      value === 'GENERAL' ||
      value === 'SHIPPING' ||
      value === 'RETURNS' ||
      value === 'PAYMENTS' ||
      value === 'HOURS' ||
      value === 'ABOUT'
    ) {
      this.faqTopic.set(value);
    }
  }

  setKnowledgeFilter(value: string): void {
    if (value === 'ALL') {
      this.knowledgeFilter.set('ALL');
      return;
    }
    if (
      value === 'GENERAL' ||
      value === 'SHIPPING' ||
      value === 'RETURNS' ||
      value === 'PAYMENTS' ||
      value === 'HOURS' ||
      value === 'ABOUT'
    ) {
      this.knowledgeFilter.set(value);
    }
  }

  topicLabel(topic: string): string {
    return (
      this.knowledgeTopics().find((item) => item.id === topic)?.label ?? 'General'
    );
  }

  onFaqAnswer(value: string): void {
    this.faqAnswer.set(value);
  }

  onImportDraft(value: string): void {
    this.importDraft.set(value);
  }

  beginFaqEdit(faq: KnowledgeFaqDto): void {
    const { id, question, answer, topic } = faq;
    this.faqEdit.set({ id, question, answer, topic });
    this.faqEditError.set(null);
    afterNextRender(() => this.faqEditQuestion()?.nativeElement.focus(), { injector: this.injector });
  }

  cancelFaqEdit(): void {
    this.faqEdit.set(null);
    this.faqEditError.set(null);
  }

  async saveFaqEdit(): Promise<void> {
    const edit = this.faqEdit();
    if (!edit || this.knowledgeBusy()) return;
    const question = edit.question.trim();
    const answer = edit.answer.trim();
    if (question.length < 4 || answer.length < 4) {
      this.faqEditError.set('Escribe una pregunta y una respuesta de al menos 4 caracteres.');
      return;
    }
    this.faqEditError.set(null);
    this.knowledgeBusy.set(true);
    try {
      const updated = await this.knowledgeApi.updateFaq(edit.id, { question, answer, topic: edit.topic });
      this.faqs.update((list) => list.map((faq) => faq.id === updated.id ? updated : faq));
      this.cancelFaqEdit();
      this.notifications.success('Entrada actualizada.');
    } catch {
      this.faqEditError.set('No se pudieron guardar los cambios. Inténtalo otra vez.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async addFaq(): Promise<void> {
    if (this.knowledgeBusy()) return;
    const question = this.faqQuestion().trim();
    const answer = this.faqAnswer().trim();
    if (question.length < 4 || answer.length < 4) {
      this.knowledgeError.set('Escribe una pregunta y una respuesta de al menos 4 caracteres.');
      return;
    }
    this.knowledgeBusy.set(true);
    this.knowledgeError.set(null);
    try {
      const created = await this.knowledgeApi.createFaq({
        question,
        answer,
        topic: this.faqTopic(),
      });
      this.faqs.update((list) => [created, ...list]);
      this.faqQuestion.set('');
      this.faqAnswer.set('');
      this.notifications.success('Entrada publicada. Tus agentes ya pueden usarla.');
    } catch {
      this.knowledgeError.set('No se pudo publicar la pregunta. Tus cambios siguen en el formulario.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async approveFaq(faq: KnowledgeFaqDto): Promise<void> {
    if (this.knowledgeBusy()) return;
    this.knowledgeBusy.set(true);
    this.knowledgeError.set(null);
    try {
      const updated = await this.knowledgeApi.approveFaq(faq.id);
      this.faqs.update((list) =>
        list.map((item) => (item.id === faq.id ? updated : item)),
      );
      this.notifications.success('Pregunta aprobada y publicada.');
    } catch {
      this.knowledgeError.set('No se pudo aprobar la pregunta. Inténtalo de nuevo.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async deleteFaq(faq: KnowledgeFaqDto): Promise<void> {
    if (this.knowledgeBusy()) return;
    this.knowledgeBusy.set(true);
    this.knowledgeError.set(null);
    try {
      await this.knowledgeApi.deleteFaq(faq.id);
      this.faqs.update((list) => list.filter((item) => item.id !== faq.id));
      this.notifications.success('Pregunta eliminada.');
    } catch {
      this.knowledgeError.set('No se pudo eliminar la pregunta. Inténtalo de nuevo.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async applySuggestedPolicies(): Promise<void> {
    if (this.knowledgeBusy()) return;
    const missing = this.missingPolicyTopics().map((item) => item.id);
    if (!missing.length) {
      this.notifications.success(
        'Ya tienes al menos una entrada publicada en cada tema clave.',
      );
      return;
    }
    this.knowledgeBusy.set(true);
    this.knowledgeError.set(null);
    try {
      const result = await this.knowledgeApi.applyPolicyTemplates(missing);
      if (!result.created.length) {
        this.notifications.success(
          'Las plantillas de esos temas ya estaban en tu base.',
        );
        return;
      }
      this.faqs.update((list) => [...result.created, ...list]);
      this.notifications.success(
        result.created.length === 1 ? 'Política sugerida añadida' : `${result.created.length} políticas sugeridas añadidas`,
      );
    } catch {
      this.knowledgeError.set('No se pudieron publicar las políticas sugeridas. Inténtalo de nuevo.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }

  async importFaqs(): Promise<void> {
    if (this.knowledgeBusy()) return;
    const rawText = this.importDraft().trim();
    if (rawText.length < 8) {
      this.knowledgeError.set('Pega al menos una pregunta con su respuesta.');
      return;
    }
    this.knowledgeBusy.set(true);
    this.knowledgeError.set(null);
    try {
      const result = await this.knowledgeApi.importPaste(
        rawText,
        this.faqTopic(),
      );
      if (result.skipped || !result.created.length) {
        this.knowledgeError.set(
          'No detectamos preguntas. Usa bloques separados o líneas Q:/A:.',
        );
        return;
      }
      this.faqs.update((list) => [...result.created, ...list]);
      this.importDraft.set('');
      this.notifications.success(
        result.created.length === 1 ? 'Borrador importado para revisión' : `${result.created.length} borradores importados para revisión`,
      );
    } catch {
      this.knowledgeError.set('No se pudieron importar las preguntas. El texto sigue en el formulario.');
    } finally {
      this.knowledgeBusy.set(false);
    }
  }
}
