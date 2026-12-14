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

export interface WhatsAppDraftButton {
  type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER';
  text: string;
  destination?: string;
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
    field: 'requestedCategory' | 'header' | 'body' | 'footer' | 'buttons' | 'variableExamples';
    code: string;
  }[];
}

@Injectable({ providedIn: 'root' })
export class MarketingApiService {
  private readonly http = inject(HttpClient);
  private readonly draftsUrl = `${environment.apiBaseUrl}/marketing/whatsapp/template-drafts`;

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
