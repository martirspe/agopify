import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type MarketingOverview =
  | { enabled: false; reason?: 'PLAN_REQUIRED' }
  | {
      enabled: true;
      whatsapp: { connectedSenders: number };
      dispatch: { decision: 'DENY'; reason: 'DISPATCH_DISABLED' };
    };

export interface MarketingControls {
  tenantPaused: boolean;
  senderPaused: boolean;
  dispatch: { decision: 'DENY'; blockers: string[] };
}

export interface MarketingFollowUp {
  dispatch: MarketingControls['dispatch'];
  blocked: boolean;
  carts: number;
  items: (
    | { kind: 'LEAD'; conversationId: string; score: number }
    | { kind: 'REACTIVATION'; conversationId: string; lastPurchase: string }
    | { kind: 'POST_SALE'; conversationId: string; orderId: string; code: string }
  )[];
  product: (Pick<MarketingProduct, 'name' | 'currency' | 'priceCents' | 'priceVaries'> & { orderId: string }) | null;
}

export interface WhatsAppMarketingTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  quality_score?: { score?: string };
  rejected_reason?: string;
}

export interface WhatsAppTemplateCatalog {
  templates: WhatsAppMarketingTemplate[];
  syncedAt: string | null;
}

export type WhatsAppMediaHeader = 'IMAGE' | 'VIDEO' | 'DOCUMENT';

export interface WhatsAppDraftButton {
  type: 'QUICK_REPLY' | 'URL' | 'URL_DYNAMIC' | 'PHONE_NUMBER';
  text: string;
  destination?: string;
  exampleSuffix?: string;
}

export interface WhatsAppDraftVariableExample {
  variable: string;
  value: string;
}

export interface WhatsAppDraftVariableBinding {
  variable: string;
  source: 'CUSTOMER_NAME' | 'PRODUCT_NAME' | 'ORDER_CODE' | 'ORDER_TOTAL' | 'CART_QUANTITY'
    | 'PAYMENT_AMOUNT' | 'SHIPMENT_TRACKING_CODE' | 'DISCOUNT_CODE' | 'STORE_NAME' | 'PRODUCT_METAFIELD';
  key?: string;
  namespace?: string;
}

export interface WhatsAppTemplateDraftContent {
  name: string;
  language: string;
  requestedCategory: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  body: string;
  header?: string | null;
  mediaHeader?: WhatsAppMediaHeader | null;
  otpButtonText?: string | null;
  otpExpirationMinutes?: number | null;
  footer?: string | null;
  buttons?: WhatsAppDraftButton[];
  variableExamples?: WhatsAppDraftVariableExample[];
  variableBindings?: WhatsAppDraftVariableBinding[];
}

export interface WhatsAppTemplateDraft extends WhatsAppTemplateDraftContent {
  id: string;
  revision: number;
  updatedAt: string;
}

export interface WhatsAppTemplateValidation {
  revision: number;
  valid: boolean;
  parameterFormat: 'NAMED' | 'POSITIONAL' | null;
  issues: {
    severity: 'ERROR' | 'WARNING' | 'RECOMMENDATION';
    field: 'requestedCategory' | 'header' | 'body' | 'footer' | 'buttons' | 'variableExamples' | 'otpButtonText' | 'otpExpirationMinutes';
    code: string;
  }[];
}

export interface MarketingAudience { id: string; name: string; revision: number; rules: unknown; }
export interface MarketingAudiencePreview { contacts: number; eligibleRecipients: number; customerKeys: string[]; }

export type MarketingCampaignObjective = 'GENERATE_SALES' | 'WIN_BACK_CUSTOMERS'
  | 'BUILD_LOYALTY' | 'PROMOTE_PRODUCTS' | 'ANNOUNCE_NEWS' | 'RECOVER_OPPORTUNITIES' | 'CUSTOM';

export type CampaignVariable = { key: string; value: string };

export interface CampaignContentRequirements {
  variables: { key: string; label: string; kind: 'TEXT' | 'URL_SUFFIX' }[];
  mediaFormat: WhatsAppMediaHeader | null;
  supported: boolean;
}

export type CampaignRecurrence = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface CampaignSchedule {
  dailyLimit?: number | null;
  batchSize?: number | null;
  batchIntervalMinutes?: number | null;
  window?: { start: string; end: string } | null;
  quietHours?: { start: string; end: string } | null;
  recurrence?: CampaignRecurrence | null;
  remainingOccurrences?: number | null;
  localDateTime: string;
  timeZone: string;
}

export type ExperimentMetric = 'CONVERSIONS' | 'NET_REVENUE' | 'REPLIES' | 'BUTTON_INTERACTIONS';

export interface CampaignDraft {
  experiment?: {
    templateId: string;
    controlPercent: number;
    durationDays: number;
    primaryMetric: ExperimentMetric;
    secondaryMetric: ExperimentMetric | null;
  } | null;
  name: string;
  description: string | null;
  objective: MarketingCampaignObjective | null;
  senderId: string | null;
  audienceId: string | null;
  templateId: string | null;
  templateVariables: CampaignVariable[];
  headerMediaFormat: WhatsAppMediaHeader | null;
  headerMediaUrl: string | null;
  schedule?: CampaignSchedule | null;
  budgetCents?: number | null;
  frequencyLimit?: number | null;
}

export interface MarketingCampaign extends Omit<CampaignDraft, 'schedule' | 'experiment'> {
  experimentTemplateId?: string | null;
  experimentControlPercent?: number | null;
  experimentDurationDays?: number | null;
  experimentPrimaryMetric?: ExperimentMetric | null;
  experimentSecondaryMetric?: ExperimentMetric | null;
  budgetCents: number | null;
  scheduledAt: string | null;
  scheduleLocalDateTime: string | null;
  scheduleTimeZone: string | null;
  dailyLimit?: number | null;
  batchSize?: number | null;
  batchIntervalMinutes?: number | null;
  batchAnchor?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  quietStart?: string | null;
  quietEnd?: string | null;
  recurrence?: CampaignRecurrence | null;
  remainingOccurrences?: number | null;
  id: string;
  revision: number;
  status: 'DRAFT' | 'PAUSED' | 'CANCELLED';
  simulationJob?: { revision: number; status: 'PENDING' | 'COMPLETED' | 'FAILED' } | null;
}

export interface CampaignCostSimulation {
  source: 'SYNTHETIC';
  currency: 'PEN';
  budgetCents: number | null;
  estimate: { rateId: string; unitCents: number; recipients: number; totalCents: number } | null;
  remainingCents: number | null;
  exceedsBudget: boolean;
}

export interface CampaignExperimentObservations {
  revision: number;
  windowClosed: boolean;
  minimumPerGroup: number;
  unclassifiedAssignments?: number;
  segments?: {
    segment: 'no_purchase' | 'first_purchase' | 'returning';
    assigned: number;
    verifiedExposures: number;
    attributableExposures: number;
    sampleSize: number;
    observed: CampaignExperimentObservations['groups'][number]['observed'];
  }[];
  timing?: {
    timeZone: string;
    followUpHours: number;
    minimumPerBand: number;
    minimumDays: number;
    minimumOutcomes: number;
    reviewedRevisions: number;
    comparisons?: {
      startHour: number;
      endHour: number;
      currency: string | null;
      A: { primary: number; secondary: number | null; sampleSize: number };
      B: { primary: number; secondary: number | null; sampleSize: number };
      suggestedVariant: 'A' | 'B' | null;
    }[];
    groups: ({
      group: 'A' | 'B';
    } & ({
      status: 'WINDOW_OPEN' | 'INSUFFICIENT_SAMPLE' | 'MIXED_CURRENCIES' | 'NO_CLEAR_LEADER';
    } | {
      status: 'RECOMMENDED';
      startHour: number;
      endHour: number;
      sampleSize: number;
      days: number;
      outcomes: number;
      score: number;
      comparisonScore: number;
      comparedBands: number;
      currency: string | null;
    }))[];
  };
  groups: {
    group: 'A' | 'B' | 'CONTROL';
    assigned: number;
    verifiedExposures: number;
    attributableExposures: number;
    sampleSize: number;
    sampleStatus: 'NO_VERIFIED_EXPOSURES' | 'WINDOW_OPEN' | 'INSUFFICIENT_SAMPLE'
      | 'DESCRIPTIVE_MINIMUM_MET' | 'CONTROL_OUTCOMES_UNAVAILABLE';
    observed: {
      conversions: number | null;
      revenue: { currency: string; netCents: number }[] | null;
      replies: number;
      buttonInteractions: number;
    } | null;
  }[];
}

export interface CampaignSimulation {
  experiment?: {
    objective: CampaignDraft['objective'];
    controlPercent: number;
    sampleSize: number;
    counts: Record<'A' | 'B' | 'CONTROL', number>;
    templateIdA?: string | null;
    templateIdB?: string;
    measurement?: {
      durationDays: number;
      startsAt: string | null;
      endsAt: string | null;
      primaryMetric: ExperimentMetric;
      secondaryMetric: ExperimentMetric | null;
      observed: null;
      evidenceStatus?: 'NO_VERIFIED_EXPOSURES';
    };
    variantBPreview?: CampaignSimulation['preview'];
  };
  batch?: {
    day: string | null;
    dailyLimit: number | null;
    used: number;
    size: number;
    pending: number;
    processed: number;
  } | null;
  cost: CampaignCostSimulation;
  mode: 'SIMULATED';
  schedule: (CampaignSchedule & { scheduledAt: string }) | null;
  preview: { header: string | null; body: string | null; mediaFormat: WhatsAppMediaHeader | null } | null;
  revision: number;
  valid: boolean;
  audience: {
    revision: number;
    selected: number;
    eligible: number;
    excluded: number;
    frequencyLimit: number | null;
    excludedByFrequency: number;
  } | null;
  issues: { code: string; message: string }[];
  warnings: { code: string; message: string }[];
  dispatch: { decision: 'DENY'; reason: 'DISPATCH_DISABLED' };
}


export type AttributionSource = 'campaign' | 'automation';
export type AttributionModel = 'DIRECT' | 'FIRST_TOUCH' | 'LAST_TOUCH';

export interface AttributionReport {
  model: AttributionModel;
  windowDays?: number;
  items: {
    revision: number; currency: string; orders: number; conversions: number; grossCents: number;
    refundedCents: number; netCents: number; assistedConversions?: number;
  }[];
}

export type MarketingDimension = 'origin' | 'day' | 'channel' | 'account' | 'template' | 'segment' | 'variant';
export type MarketingRevenue = AttributionReport['items'][number];
export interface MarketingComparison {
  since: string;
  previousSince: string;
  until: string;
  current: MarketingRevenue[];
  previous: MarketingRevenue[];
}
export interface MarketingDashboard {
  since: string;
  until: string;
  simulations: { completed: number; blocked: number; matches: number };
  totals: MarketingRevenue[];
  items: (MarketingRevenue & { day?: string; name?: string; campaignId?: string; triggerId?: string; dimensionKey?: string | null })[];
}

export interface WhatsAppMessageMetrics {
  since: string;
  until: string;
  accepted: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  withoutReceipt: number;
  replies: number;
  replied: number;
  repliedDelivered: number;
  buttonReplies: number;
  buttonMessages: number;
  buttonDelivered: number;
  buttonRate: number | null;
  deliveryRate: number | null;
  readRate: number | null;
  responseRate: number | null;
}

export interface CampaignSimulationMetrics {
  completed: number;
  blocked: number;
  processed: number;
  uniqueRecipients: number;
  costs: { currency: string; totalCents: number }[];
  unpriced: number;
  latestAudience: { revision: number; selected: number; eligible: number; excluded: number } | null;
  eligibilityRate: number | null;
}

export interface AutomationSimulationMetrics {
  evaluated: number;
  matched: number;
  completed: number;
  waiting: number;
  cancelled: number;
  expired: number;
  goalEvaluated: number;
  goalReached: number;
  goalRate: number | null;
}

export interface CampaignSimulatedExecution {
  revision: number;
  scheduledAt: string;
  executedAt: string;
  status: 'COMPLETED' | 'BLOCKED';
  result: Pick<CampaignSimulation, 'batch' | 'mode' | 'audience' | 'cost' | 'issues' | 'warnings' | 'dispatch' | 'experiment'> & {
    simulatedRecipients: number;
    nextSchedule?: CampaignSchedule & { scheduledAt: string; revision: number; batchAnchor?: string | null } | null;
  };
}

export type MarketingProduct = Pick<import('@agopify/contracts').PublicProductCard,
  'handle' | 'name' | 'priceCents' | 'currency' | 'priceVaries'>;
export type ProductRecommendations = {
  seed: MarketingProduct;
  items: { product: MarketingProduct; reason: import('@agopify/contracts').StoreRecommendations['items'][number]['reason'] }[];
};

@Injectable({ providedIn: 'root' })
export class MarketingApiService {
  private readonly automationUrl = `${environment.apiBaseUrl}/marketing/automations`;
  private readonly productsUrl = `${environment.apiBaseUrl}/marketing/products`;

  searchProducts(q: string) {
    return firstValueFrom(this.http.get<MarketingProduct[]>(this.productsUrl, { params: { q } }));
  }

  followUp(channelId: string) {
    return firstValueFrom(this.http.get<MarketingFollowUp>(
      `${environment.apiBaseUrl}/marketing/follow-up/${encodeURIComponent(channelId)}`,
    ));
  }

  recommendProducts(handle: string) {
    return firstValueFrom(this.http.get<ProductRecommendations>(`${this.productsUrl}/recommendations`, {
      params: { handle },
    }));
  }

  dashboard(model: AttributionModel, windowDays: number, days: number, dimension: MarketingDimension) {
    return firstValueFrom(this.http.get<MarketingDashboard>(
      `${environment.apiBaseUrl}/marketing/dashboard`, { params: { model, windowDays, days, dimension } },
    ));
  }

  comparison(model: AttributionModel, windowDays: number, days: number) {
    return firstValueFrom(this.http.get<MarketingComparison>(
      `${environment.apiBaseUrl}/marketing/dashboard/comparison`, { params: { model, windowDays, days } },
    ));
  }

  issueReference(source: AttributionSource, id: string, revision: number, variant?: 'A' | 'B') {
    return firstValueFrom(this.http.post<{ token: string; expiresAt: string; revision: number }>(
      `${environment.apiBaseUrl}/marketing/attribution/${source}/${encodeURIComponent(id)}/${revision}/references`, { variant },
    ));
  }

  attribution(source: AttributionSource, id: string, model: AttributionModel, windowDays: number) {
    return firstValueFrom(this.http.get<AttributionReport>(
      `${environment.apiBaseUrl}/marketing/attribution/${source}/${encodeURIComponent(id)}`,
      { params: { model, windowDays } },
    ));
  }

  automationDrafts(after?: string) {
    return firstValueFrom(this.http.get<{ items: AutomationDraft[]; nextCursor: string | null }>(
      `${this.automationUrl}/triggers`, { params: after ? { after } : {} },
    ));
  }

  automationRecipes() {
    return firstValueFrom(this.http.get<{ items: (AutomationContent & { key: string })[] }>(`${this.automationUrl}/recipes`));
  }

  createAutomationRecipe(key: string) {
    return firstValueFrom(this.http.post<AutomationDraft>(`${this.automationUrl}/recipes/${encodeURIComponent(key)}/draft`, {}));
  }

  saveAutomation(content: AutomationContent, draft?: AutomationDraft) {
    return firstValueFrom(draft
      ? this.http.put<AutomationDraft>(`${this.automationUrl}/triggers/${encodeURIComponent(draft.id)}/draft`, { ...content, draftRevision: draft.draftRevision })
      : this.http.post<AutomationDraft>(`${this.automationUrl}/triggers`, { ...content, publish: false }));
  }

  publishAutomation(draft: AutomationDraft) {
    return firstValueFrom(this.http.post<AutomationDraft>(`${this.automationUrl}/triggers/${encodeURIComponent(draft.id)}/publish`, { draftRevision: draft.draftRevision }));
  }

  automationSimulationMetrics(id: string, version: number) {
    return firstValueFrom(this.http.get<AutomationSimulationMetrics>(
      `${this.automationUrl}/triggers/${encodeURIComponent(id)}/versions/${version}/simulation-metrics`,
    ));
  }

  automationVersion(id: string, version: number) {
    return firstValueFrom(this.http.get<AutomationVersion>(`${this.automationUrl}/triggers/${encodeURIComponent(id)}/versions/${version}`));
  }

  simulateAutomation(input: Pick<AutomationContent, 'type' | 'customName'> & {
    eventId: string; subjectKey: string; occurredAt: string; facts: Record<string, AutomationFact>;
  }) {
    return firstValueFrom(this.http.post<AutomationSimulation>(`${this.automationUrl}/simulated-events`, input));
  }

  automationSimulation(id: string, action?: 'resume' | 'cancel') {
    const url = `${this.automationUrl}/simulated-events/${encodeURIComponent(id)}`;
    return firstValueFrom(action
      ? this.http.post<AutomationSimulation>(`${url}/control`, { action })
      : this.http.get<AutomationSimulation>(url));
  }
  private readonly http = inject(HttpClient);
  private readonly draftsUrl = `${environment.apiBaseUrl}/marketing/whatsapp/template-drafts`;

  private readonly audienceUrl = `${environment.apiBaseUrl}/marketing/audiences`;

  private readonly campaignUrl = `${environment.apiBaseUrl}/marketing/campaigns`;

  campaigns(page: number) {
    return firstValueFrom(this.http.get<MarketingCampaign[]>(this.campaignUrl, { params: { page } }));
  }

  saveCampaign(draft: CampaignDraft, current: MarketingCampaign | null) {
    if (!current) return firstValueFrom(this.http.post<MarketingCampaign>(this.campaignUrl, draft));
    return firstValueFrom(this.http.put<MarketingCampaign>(
      `${this.campaignUrl}/${encodeURIComponent(current.id)}`, { ...draft, revision: current.revision },
    ));
  }

  campaignContentRequirements(senderId: string, templateId: string) {
    return firstValueFrom(this.http.get<CampaignContentRequirements>(
      `${this.campaignUrl}/content-requirements`, { params: { senderId, templateId } },
    ));
  }

  campaign(id: string) {
    return firstValueFrom(this.http.get<MarketingCampaign>(
      `${this.campaignUrl}/${encodeURIComponent(id)}`,
    ));
  }

  controlCampaignSimulation(campaign: MarketingCampaign, action: 'pause' | 'resume' | 'cancel' | 'retry') {
    return firstValueFrom(this.http.post<MarketingCampaign>(
      `${this.campaignUrl}/${encodeURIComponent(campaign.id)}/simulation-control`,
      { action, revision: campaign.revision },
    ));
  }

  campaignSimulationMetrics(campaignId: string) {
    return firstValueFrom(this.http.get<CampaignSimulationMetrics>(
      `${this.campaignUrl}/${encodeURIComponent(campaignId)}/simulation-metrics`,
    ));
  }

  campaignSimulatedExecutions(campaignId: string) {
    return firstValueFrom(this.http.get<CampaignSimulatedExecution[]>(
      `${this.campaignUrl}/${encodeURIComponent(campaignId)}/simulated-executions`,
    ));
  }

  campaignExperimentObservations(campaignId: string, revision: number) {
    return firstValueFrom(this.http.get<CampaignExperimentObservations>(
      `${this.campaignUrl}/${encodeURIComponent(campaignId)}/experiment-observations/${revision}`,
    ));
  }

  executeCampaignSimulation(campaign: MarketingCampaign) {
    return firstValueFrom(this.http.post<CampaignSimulatedExecution>(
      `${this.campaignUrl}/${encodeURIComponent(campaign.id)}/simulated-executions`, { revision: campaign.revision },
    ));
  }

  simulateCampaign(campaign: MarketingCampaign, experimentControlPercent?: number) {
    return firstValueFrom(this.http.post<CampaignSimulation>(
      `${this.campaignUrl}/${encodeURIComponent(campaign.id)}/simulate`, { revision: campaign.revision, experimentControlPercent },
    ));
  }


  audiences() {
    return firstValueFrom(this.http.get<MarketingAudience[]>(this.audienceUrl));
  }

  audienceCustomers(q: string, page: number) {
    return firstValueFrom(this.http.get<{ items: { key: string; name: string | null }[]; total: number; page: number; pageSize: number }>(
      `${this.audienceUrl}/customers`, { params: { q, page } },
    ));
  }

  previewAudience(rules: unknown) {
    return firstValueFrom(this.http.post<MarketingAudiencePreview>(`${this.audienceUrl}/preview`, { rules }));
  }

  saveAudience(name: string, rules: unknown) {
    return firstValueFrom(this.http.post<MarketingAudience>(this.audienceUrl, { name, rules }));
  }

  updateAudience(audience: MarketingAudience, name: string, rules: unknown) {
    return firstValueFrom(this.http.put<MarketingAudience>(
      `${this.audienceUrl}/${encodeURIComponent(audience.id)}`, { name, rules, revision: audience.revision },
    ));
  }

  snapshotAudience(audience: MarketingAudience) {
    return firstValueFrom(this.http.post<{ id: string; customerKeys: string[]; eligibleRecipientKeys: string[] }>(
      `${this.audienceUrl}/${encodeURIComponent(audience.id)}/snapshots`, { revision: audience.revision },
    ));
  }

  templateDrafts() {
    return firstValueFrom(this.http.get<WhatsAppTemplateDraft[]>(this.draftsUrl));
  }

  validateTemplateDraft(id: string) {
    return firstValueFrom(this.http.get<WhatsAppTemplateValidation>(
      `${this.draftsUrl}/${encodeURIComponent(id)}/validation`,
    ));
  }

  removeTemplateDraft(draft: WhatsAppTemplateDraft) {
    return firstValueFrom(this.http.delete<void>(
      `${this.draftsUrl}/${encodeURIComponent(draft.id)}`,
      { params: { revision: draft.revision } },
    ));
  }

  saveTemplateDraft(content: WhatsAppTemplateDraftContent, draft?: WhatsAppTemplateDraft) {
    return firstValueFrom(draft
      ? this.http.put<WhatsAppTemplateDraft>(`${this.draftsUrl}/${encodeURIComponent(draft.id)}`, { ...content, revision: draft.revision })
      : this.http.post<WhatsAppTemplateDraft>(this.draftsUrl, content));
  }

  overview() {
    return firstValueFrom(
      this.http.get<MarketingOverview>(`${environment.apiBaseUrl}/marketing/overview`),
    );
  }

  messageMetrics(channelId: string) {
    return firstValueFrom(this.http.get<WhatsAppMessageMetrics>(
      `${environment.apiBaseUrl}/marketing/whatsapp/${encodeURIComponent(channelId)}/message-metrics`,
    ));
  }

  controls(channelId: string) {
    return firstValueFrom(this.http.get<MarketingControls>(this.controlUrl(channelId)));
  }

  setPaused(paused: boolean, channelId?: string) {
    return firstValueFrom(this.http.put<void>(this.controlUrl(channelId), { paused }));
  }

  templateCatalog(channelId: string) {
    return firstValueFrom(this.http.get<WhatsAppTemplateCatalog>(this.templateUrl(channelId)));
  }

  syncTemplateCatalog(channelId: string) {
    return firstValueFrom(this.http.post<WhatsAppTemplateCatalog>(`${this.templateUrl(channelId)}/sync`, {}));
  }

  private templateUrl(channelId: string) {
    return `${environment.apiBaseUrl}/marketing/whatsapp/${encodeURIComponent(channelId)}/templates`;
  }

  private controlUrl(channelId?: string) {
    const scope = channelId === undefined ? 'tenant' : `whatsapp/${encodeURIComponent(channelId)}`;
    return `${environment.apiBaseUrl}/marketing/controls/${scope}`;
  }
}

export type AutomationFact = string | number | boolean;
export type AutomationConditions = {
  mode: 'ALL' | 'ANY';
  rules: { field: string; operator: 'EQ' | 'NEQ' | 'GTE' | 'LTE'; value: AutomationFact }[];
};
export type AutomationAction = {
  type: string;
  targetKey?: string;
  minutes?: number;
  conditions?: AutomationConditions;
  value?: string | boolean;
  next?: number;
  onTrue?: number;
  onFalse?: number;
  goalName?: string;
};
export type AutomationContent = {
  name: string;
  type: string;
  customName?: string;
  conditions?: AutomationConditions;
  actions: AutomationAction[];
};
export type AutomationDraft = AutomationContent & {
  id: string;
  draftRevision: number;
  publishedVersion: number | null;
};
export type AutomationVersion = AutomationContent & {
  version: number;
  draftRevision: number;
  publishedAt: string;
};
export type AutomationSimulation = {
  event: { eventId: string };
  dispatch: { decision: 'DENY' };
  evaluations: {
    trigger: { id: string; name: string };
    version: number;
    passed: boolean;
    checks: { field: string; outcome: string }[];
    executionStatus: 'WAITING' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
    resumeAt: string | null;
    actionResults: {
      position: number; type: string; status: string; reason?: string; simulatedAt: string;
      destination?: number; goal?: { name: string; reached: boolean };
    }[];
  }[];
};
