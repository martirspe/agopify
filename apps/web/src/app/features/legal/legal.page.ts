import { environment } from '../../../environments/environment';
import { ChangeDetectionStrategy, Component, DOCUMENT, OnDestroy, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DsAppearanceComponent, DsIconComponent } from '@agopify/ui';
import { type Inline, LEGAL_DOCS, type LegalSlug, legalUpdatedLabel } from './legal-content';
import { PLATFORM_LEGAL } from './legal-identity';
import { ComplaintsBookComponent } from './complaints-book.component';
import { MARKETING_ORIGIN } from '../marketing/marketing-seo';
import { MarketingFloatingActionsComponent } from '../marketing/marketing-floating-actions.component';
import { ConsentService } from '../../core/tracking/consent.service';

@Component({
  selector: 'app-legal-page',
  standalone: true,
  imports: [DsAppearanceComponent, NgTemplateOutlet, RouterLink, DsIconComponent, ComplaintsBookComponent, MarketingFloatingActionsComponent],
  templateUrl: './legal.page.html',
  styleUrl: './legal.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LegalPage implements OnDestroy {
  readonly consoleUrl = environment.consoleUrl;
  private readonly slug = inject(ActivatedRoute).snapshot.data['slug'] as LegalSlug | undefined;
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  readonly consent = inject(ConsentService);

  readonly docs = LEGAL_DOCS;
  readonly doc = this.slug ? (LEGAL_DOCS.find((d) => d.slug === this.slug) ?? null) : null;
  readonly legal = PLATFORM_LEGAL;
  readonly updated = legalUpdatedLabel();
  readonly year = new Date().getFullYear();

  constructor() {
    const title = `${this.doc?.title ?? 'Centro legal'} — Agopify`;
    const description =
      this.doc?.description ?? 'Términos, políticas y Libro de Reclamaciones de Agopify.';
    const url = `${MARKETING_ORIGIN}/${this.doc?.slug ?? 'legal'}`;
    inject(Title).setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:type', content: 'article' });
    this.meta.updateTag({ property: 'og:locale', content: 'es_PE' });
    this.meta.updateTag({ property: 'og:site_name', content: 'Agopify' });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ name: 'twitter:card', content: 'summary' });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    const canonical = this.document.querySelector<HTMLLinkElement>('link[data-legal-canonical]') ?? this.document.createElement('link');
    canonical.setAttribute('data-legal-canonical', '');
    canonical.rel = 'canonical';
    canonical.href = url;
    this.document.head.appendChild(canonical);
    if (this.doc) {
      const schema = this.document.querySelector<HTMLScriptElement>('script[data-legal-schema]') ?? this.document.createElement('script');
      schema.setAttribute('data-legal-schema', '');
      schema.type = 'application/ld+json';
      schema.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Centro legal', item: `${MARKETING_ORIGIN}/legal` },
          { '@type': 'ListItem', position: 2, name: this.doc.title, item: url },
        ],
      }).replace(/</g, '\\u003c');
      this.document.head.appendChild(schema);
    }
  }

  ngOnDestroy(): void {
    this.document.querySelector('link[data-legal-canonical]')?.remove();
    this.document.querySelector('script[data-legal-schema]')?.remove();
    for (const key of ['og:type', 'og:locale', 'og:site_name', 'og:title', 'og:description', 'og:url']) {
      this.meta.removeTag(`property='${key}'`);
    }
    for (const key of ['twitter:card', 'twitter:title', 'twitter:description']) {
      this.meta.removeTag(`name='${key}'`);
    }
  }

  asObject(part: Inline) {
    return typeof part === 'string' ? null : part;
  }

  print(): void {
    window.print();
  }
}
