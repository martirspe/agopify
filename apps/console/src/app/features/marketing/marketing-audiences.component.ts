import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsSelectComponent } from '@agopify/ui';
import { MarketingApiService, type MarketingAudience, type MarketingAudiencePreview } from '../../core/api/marketing-api.service';
import { proposeAudience } from './ago-audience-proposal';

type Condition = { kind: 'condition'; excluded: boolean; field: string; op: 'gte' | 'lte'; number: number; text: string; currency: string; flag: boolean };
type Group = { kind: 'group'; excluded: boolean; mode: 'all' | 'any'; children: RuleNode[] };
type RuleNode = Condition | Group;
const initial = (): Condition => ({ kind: 'condition', excluded: false, field: 'paidOrders', op: 'gte', number: 1, text: 'WHATSAPP', currency: 'PEN', flag: true });
const group = (): Group => ({ kind: 'group', excluded: false, mode: 'all', children: [initial()] });

function encode(node: RuleNode): unknown {
  let rule: unknown;
  if (node.kind === 'group') {
    rule = { [node.mode]: node.children.map(encode) };
  } else {
    const { field, op, number, text, currency, flag } = node;
    if (field === 'pendingPayment') rule = { field, value: flag };
    else if (field === 'name' || field === 'channel') rule = { field, value: text };
    else rule = { field, op, value: number, ...(field === 'spend' && { currency }) };
  }
  return node.excluded ? { not: rule } : rule;
}

function decode(input: unknown, depth = 0): RuleNode {
  if (!input || typeof input !== 'object' || Array.isArray(input) || depth > 5) throw new Error('Invalid rule');
  const rule = input as Record<string, unknown>;
  if ('not' in rule) {
    const child = decode(rule['not'], depth + 1);
    child.excluded = !child.excluded;
    return child;
  }
  const mode = 'all' in rule ? 'all' : 'any' in rule ? 'any' : null;
  if (mode) {
    const children = rule[mode];
    if (!Array.isArray(children) || !children.length || children.length > 8) throw new Error('Invalid group');
    return { kind: 'group', excluded: false, mode, children: children.map(child => decode(child, depth + 1)) };
  }
  const condition = initial();
  const field = rule['field'];
  if (typeof field !== 'string' || !['paidOrders', 'daysSincePurchase', 'daysSinceActivity', 'spend', 'name', 'channel', 'pendingPayment'].includes(field)) throw new Error('Invalid field');
  condition.field = field;
  if (field === 'name' || field === 'channel') {
    if (typeof rule['value'] !== 'string') throw new Error('Invalid text');
    condition.text = rule['value'];
  } else if (field === 'pendingPayment') {
    if (typeof rule['value'] !== 'boolean') throw new Error('Invalid flag');
    condition.flag = rule['value'];
  } else {
    if (typeof rule['value'] !== 'number' || (rule['op'] !== 'gte' && rule['op'] !== 'lte')) throw new Error('Invalid number');
    condition.number = rule['value'];
    condition.op = rule['op'];
    if (field === 'spend') {
      if (typeof rule['currency'] !== 'string') throw new Error('Invalid currency');
      condition.currency = rule['currency'];
    }
  }
  return condition;
}

function ruleDepth(node: RuleNode): number {
  return Number(node.excluded) + (node.kind === 'group' ? 1 + Math.max(...node.children.map(ruleDepth)) : 0);
}

@Component({
  selector: 'app-marketing-audiences',
  imports: [FormsModule, NgTemplateOutlet, DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsSelectComponent],
  templateUrl: './marketing-audiences.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingAudiencesComponent {
  private readonly api = inject(MarketingApiService);
  protected readonly audiences = signal<MarketingAudience[] | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly feedback = signal('');
  protected readonly preview = signal<MarketingAudiencePreview | null>(null);
  protected readonly agoProposal = signal<ReturnType<typeof proposeAudience> | null>(null);
  protected agoDescription = '';
  protected rulesEdited = false;
  protected editing: MarketingAudience | null = null;
  protected name = '';
  protected root: Group = group();
  protected kind: 'dynamic' | 'static' = 'dynamic';
  protected members: string[] = [];
  protected query = '';
  protected results = signal<Awaited<ReturnType<MarketingApiService['audienceCustomers']>> | null>(null);

  protected search(page = 1) {
    return this.execute(async () => this.results.set(await this.api.audienceCustomers(this.query.trim(), page)));
  }

  protected toggleMember(key: string) {
    if (this.members.includes(key)) this.members = this.members.filter(member => member !== key);
    else if (this.members.length < 1000) this.members = [...this.members, key];
    this.changed();
  }

  private selection() {
    return this.kind === 'static' ? { members: this.members } : encode(this.root);
  }

  protected changed() {
    this.rulesEdited = true;
    this.preview.set(null);
    this.error.set('');
  }

  protected prepareAgoRules() {
    if (!this.agoDescription.trim() || this.agoDescription.length > 600) return;
    this.agoProposal.set(proposeAudience(this.agoDescription));
  }

  protected applyAgoRules() {
    const proposal = this.agoProposal();
    if (!proposal?.rules || this.editing || this.kind !== 'dynamic' || this.rulesEdited) return;
    const root = decode(proposal.rules);
    if (root.kind !== 'group') return;
    this.root = root;
    this.agoProposal.set(null);
    this.agoDescription = '';
    this.changed();
  }

  protected add(parent: Group, nested = false) {
    if (parent.children.length >= 8) return;
    parent.children.push(nested ? group() : initial());
    if (ruleDepth(this.root) > 5) {
      parent.children.pop();
      this.error.set('Alcanzaste el límite de profundidad de las reglas.');
      return;
    }
    this.changed();
  }

  protected remove(parent: Group, index: number) {
    if (parent.children.length <= 1) return;
    parent.children.splice(index, 1);
    this.changed();
  }

  protected toggleExclusion(node: RuleNode, excluded: boolean) {
    const previous = node.excluded;
    node.excluded = excluded;
    if (ruleDepth(this.root) > 5) {
      node.excluded = previous;
      this.error.set('Alcanzaste el límite de profundidad de las reglas.');
      return;
    }
    this.changed();
  }

  protected edit(audience: MarketingAudience) {
    if (this.busy()) return;
    try {
      const rules = audience.rules;
      this.kind = 'dynamic';
      this.members = [];
      if (rules && typeof rules === 'object' && 'members' in rules && Array.isArray(rules.members) && rules.members.every((key: unknown) => typeof key === 'string')) {
        this.kind = 'static';
        this.members = [...rules.members];
        this.root = group();
        this.editing = audience;
        this.name = audience.name;
        this.changed();
        this.feedback.set('');
        return;
      }
      const node = decode(rules);
      // A standalone condition uses a single-child AND group in the editor.
      const root = node.kind === 'group'
        ? node
        : { kind: 'group' as const, mode: 'all' as const, excluded: false, children: [node] };
      if (ruleDepth(root) > 5) throw new Error('Rule too deep');
      this.root = root;
      this.editing = audience;
      this.name = audience.name;
      this.changed();
      this.feedback.set('');
    } catch {
      this.error.set('Esta audiencia contiene reglas que el constructor todavía no admite.');
    }
  }

  protected cancel() {
    this.editing = null;
    this.name = '';
    this.root = group();
    this.kind = 'dynamic';
    this.members = [];
    this.query = '';
    this.results.set(null);
    this.changed();
    this.rulesEdited = false;
    this.agoProposal.set(null);
    this.agoDescription = '';
    this.feedback.set('');
  }

  private async execute(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.feedback.set('');
    try { await action(); }
    catch (error) {
      this.error.set(error instanceof HttpErrorResponse && error.status === 409
        ? 'La audiencia cambió. Consulta la lista y vuelve a abrirla antes de guardar.'
        : 'No se pudo completar la operación. Revisa las reglas e inténtalo otra vez.');
    }
    finally { this.busy.set(false); }
  }

  protected load() {
    return this.execute(async () => { this.audiences.set(await this.api.audiences()); });
  }

  protected evaluate() {
    this.preview.set(null);
    return this.execute(async () => { this.preview.set(await this.api.previewAudience(this.selection())); });
  }

  protected async save(): Promise<void> {
    if (!this.name.trim()) { this.error.set('Indica un nombre para la audiencia.'); return; }
    await this.execute(async () => {
      const name = this.name.trim();
      const rules = this.selection();
      const audience = this.editing
        ? await this.api.updateAudience(this.editing, name, rules)
        : await this.api.saveAudience(name, rules);
      this.audiences.update(items => [audience, ...(items ?? []).filter(item => item.id !== audience.id)]);
      this.cancel();
      this.feedback.set('Audiencia guardada.');
    });
  }

  protected snapshot(audience: MarketingAudience) {
    return this.execute(async () => {
      const snapshot = await this.api.snapshotAudience(audience);
      this.feedback.set('Instantánea guardada con ' + snapshot.customerKeys.length + ' contactos y ' + snapshot.eligibleRecipientKeys.length + ' destinatarios con consentimiento.');
    });
  }
}
