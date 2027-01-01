import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PublicProductDetail, PublicSetPiece } from '@agopify/contracts';

/** Merchant-written product sheet: specifications, contents, policies and questions. */
@Component({
  selector: 'store-product-facts',
  imports: [RouterLink],
  host: { '[hidden]': '!hasContent()' },
  templateUrl: './product-facts.component.html',
  styleUrl: './product-facts.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFactsComponent {
  readonly product = input.required<
    Pick<PublicProductDetail, 'kind' | 'details' | 'descriptionShort' | 'descriptionFull'>
  >();
  readonly pieces = input<PublicSetPiece[]>([]);
  readonly details = computed(() => this.product().details);
  readonly isService = computed(() => this.product().kind === 'SERVICE');
  readonly contents = computed(() => {
    const names = new Set(this.pieces().map((piece) => piece.name.trim().toLowerCase()));
    return this.details().contents.filter((item) => !names.has(item.trim().toLowerCase()));
  });
  readonly benefits = computed(() => {
    const { descriptionShort, descriptionFull, details } = this.product();
    const descriptions = [descriptionShort?.trim(), descriptionFull?.trim()];
    return details.benefits.filter((benefit) => !descriptions.includes(benefit.trim()));
  });

  readonly hasContent = computed(() => {
    const d = this.details();
    return Boolean(
      this.pieces().length || d.size || d.highlights.length || this.benefits().length ||
      d.scent.length || d.usage.length || d.notes.length || d.audience ||
      d.attributes.length || this.contents().length || d.requirements.length ||
      d.coverage || d.warranty || d.cancellation || d.faqs.length || d.useCases.length ||
      d.exclusions.length || d.compatibility.length || d.returns ||
      d.digitalFormat || d.license || d.accessDuration,
    );
  });
}
