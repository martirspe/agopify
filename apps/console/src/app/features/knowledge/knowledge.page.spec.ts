import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeApiService, KnowledgeFaqDto } from '../../core/api/knowledge-api.service';
import { KnowledgePage } from './knowledge.page';

async function setupKnowledge(firstLoadError?: Error) {
  const knowledge = {
    listFaqs: vi.fn(async () => []),
    listJourneys: async () => [],
    getPolicyCatalog: async () => ({ topics: [], templates: [] }),
    applyPolicyTemplates: vi.fn(),
    updateFaq: vi.fn(),
  };
  if (firstLoadError) knowledge.listFaqs.mockRejectedValueOnce(firstLoadError);
  TestBed.configureTestingModule({
    imports: [KnowledgePage],
    providers: [{ provide: KnowledgeApiService, useValue: knowledge }],
  });
  const fixture = TestBed.createComponent(KnowledgePage);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, knowledge };
}

afterEach(() => TestBed.resetTestingModule());

describe('business knowledge', () => {
  it('opens an old agent link at the independent knowledge page', async () => {
    const consoleRoutes = routes.find(route => route.children?.some(child => child.path === 'seller/knowledge'))?.children ?? [];
    const listFaqs = vi.fn(async () => []);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(consoleRoutes.filter(route => route.path === 'seller/knowledge' || route.path === 'knowledge')),
        { provide: KnowledgeApiService, useValue: { listFaqs, getPolicyCatalog: async () => null } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/seller/knowledge?agent=old-agent', KnowledgePage);
    expect(TestBed.inject(Router).url).toBe('/knowledge');
    expect(listFaqs).toHaveBeenCalledOnce();
  });

  it('edits a newly added policy template and preserves the edit if saving fails', async () => {
    const { fixture, page, knowledge } = await setupKnowledge();
    const template: KnowledgeFaqDto = {
      id: 'policy-1', topic: 'SHIPPING', question: '¿Hacen envíos?', answer: 'Confirma el destino por chat.',
      tags: [], source: 'TEMPLATE', reviewStatus: 'APPROVED', isPublished: true, sortOrder: 0, createdAt: '', updatedAt: '',
    };
    page.policyCatalog.set({ topics: [{ id: 'SHIPPING', label: 'Envíos', hint: '' }], templates: [] });
    knowledge.applyPolicyTemplates.mockResolvedValue({ created: [template], skipped: 0 });
    await page.applySuggestedPolicies();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLButtonElement>('.faq-list ds-button button')!.click();
    fixture.detectChanges();
    const answer = host.querySelector<HTMLTextAreaElement>('.faq-list textarea')!;
    expect(answer.value).toBe(template.answer);
    answer.value = 'Enviamos a Lima los días hábiles.';
    answer.dispatchEvent(new Event('input', { bubbles: true }));
    knowledge.updateFaq.mockRejectedValueOnce(new Error('offline'));
    await page.saveFaqEdit();
    expect(page.faqEdit()?.answer).toBe(answer.value);
    expect(page.faqEditError()).toContain('Inténtalo otra vez.');
    knowledge.updateFaq.mockResolvedValueOnce({ ...template, answer: answer.value });
    await page.saveFaqEdit();
    fixture.detectChanges();
    expect(knowledge.updateFaq).toHaveBeenLastCalledWith(template.id, { topic: template.topic, question: template.question, answer: answer.value });
    expect(host.querySelector('.faq-list')?.textContent).toContain(answer.value);
    expect(page.publishedFaqCount()).toBe(1);
  });

  it('loads and retries independently of any agent', async () => {
    const { fixture, page } = await setupKnowledge(new Error('offline'));
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h1')?.textContent).toBe('Conocimiento');
    expect(host.textContent).toContain('Todos los agentes de tu negocio');
    expect(host.textContent).toContain('No pudimos cargar Conocimiento');
    expect(host.textContent).not.toContain('Aún no hay preguntas ni políticas');
    await page.loadKnowledge();
    fixture.detectChanges();
    expect(host.textContent).toContain('Aún no hay preguntas ni políticas');
  });
});
