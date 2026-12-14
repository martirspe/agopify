import { Injectable, Logger } from '@nestjs/common';
import { ChannelCredentialsService } from './channel-credentials.service';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { MetaTemplate } from '../conversations/message-templates';
import { AudioHttpError, retryAudioRequest } from '../common/audio-request-retry';

type TemplateConnection = {
  wabaId: string;
  accessToken: string;
  appSecretEnc?: string;
};

export type MetaTemplateCatalogEntry = MetaTemplate & {
  quality_score?: { score?: string };
  rejected_reason?: string;
  last_updated_time?: string;
};

type TemplateListResult<T> =
  | { ok: true; templates: T[]; error?: never }
  | { ok: false; error: string; templates?: never };

const TEMPLATE_FIELDS =
  'id,name,language,category,status,components,parameter_format';
const INCOMPLETE_TEMPLATE_CATALOG =
  'No pudimos completar la consulta de plantillas. Inténtalo de nuevo.';

function metaSendError(code: number | undefined, status: number): string {
  const reasons: Record<number, string> = {
    190: 'La autorización de Meta venció. Vuelve a conectar WhatsApp.',
    10: 'Faltan permisos de Meta. Autoriza la administración y mensajería de WhatsApp al reconectar.',
    200: 'Faltan permisos de Meta. Autoriza la administración y mensajería de WhatsApp al reconectar.',
    132001: 'La plantilla no existe en esta cuenta o en el idioma seleccionado. Actualiza las plantillas.',
    132000: 'Las variables no coinciden con las que exige la plantilla.',
    132012: 'El formato de los parámetros no coincide con la plantilla aprobada.',
    132015: 'Meta pausó esta plantilla. Elige otra plantilla aprobada.',
    132016: 'Meta deshabilitó esta plantilla. Elige otra plantilla aprobada.',
    131047: 'La ventana de 24 horas está cerrada. Envía una plantilla aprobada y espera la respuesta del cliente.',
    131042: 'Revisa el método de pago de la cuenta de WhatsApp en Meta.',
    131049: 'Meta limitó la entrega para proteger la experiencia del destinatario. No repitas el envío inmediatamente.',
    130429: 'Se alcanzó el límite de envíos de WhatsApp. Inténtalo más tarde.',
  };
  return `${reasons[code ?? 0] ?? 'Meta rechazó la solicitud. Revisa el estado de tu cuenta de WhatsApp.'} (${code ? `Meta ${code}` : `HTTP ${status}`})`;
}

/** Meta keeps uploaded media for 30 days; ids are reused well inside that window. */
const MEDIA_ID_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEDIA_ID_CACHE_MAX = 500;
const AUDIO_MAX_BYTES = 16 * 1024 * 1024;
const AUDIO_EXTENSIONS = new Map([
  ['audio/ogg', 'ogg'],
  ['audio/mpeg', 'mp3'],
  ['audio/mp4', 'm4a'],
]);

function isPlaceholderToken(token: string): boolean {
  return !token.startsWith('enc:') && (token.length < 20 || /placeholder|replace|demo|test/i.test(token));
}

@Injectable()
export class MetaWhatsAppClient {
  constructor(private readonly credentials?: ChannelCredentialsService, private readonly config?: ConfigService) {}

  private get graphBase(): string { return `https://graph.facebook.com/${this.config?.get<string>('META_GRAPH_VERSION') || 'v26.0'}`; }

  private token(value: string): string {
    if (value.startsWith('enc:') && !this.credentials) throw new Error('Channel credentials unavailable');
    return this.credentials?.open(value) ?? value;
  }
  private authenticatedUrl(path: string, params: { accessToken: string; appSecretEnc?: string }): string {
    const url = new URL(`${this.graphBase}/${path}`);
    const secret = params.appSecretEnc ? this.token(params.appSecretEnc) : this.config?.get<string>('META_APP_SECRET');
    if (secret) url.searchParams.set('appsecret_proof', createHmac('sha256', secret).update(this.token(params.accessToken)).digest('hex'));
    return url.toString();
  }
  private readonly logger = new Logger(MetaWhatsAppClient.name);
  private readonly mediaIds = new Map<string, { id: string; expiresAt: number }>();

  async downloadAudio(
    mediaId: string,
    params: { phoneNumberId: string; accessToken: string; appSecretEnc?: string },
  ): Promise<File | null> {
    if (!/^\d+$/.test(mediaId)) return null;
    const lookup = new URL(this.authenticatedUrl(mediaId, params));
    lookup.searchParams.set('phone_number_id', params.phoneNumberId);
    const headers = { Authorization: `Bearer ${this.token(params.accessToken)}` };
    // A new lookup on retry also refreshes a download URL that expired.
    return retryAudioRequest((signal) => this.fetchAudio(lookup, headers, signal), 8000, 17_000);
  }

  private async fetchAudio(lookup: URL, headers: HeadersInit, signal: AbortSignal): Promise<File | null> {
    const options = { headers, redirect: 'error' as const, signal };
    const metadata = await fetch(lookup, options);
    if (!metadata.ok) {
      await metadata.body?.cancel();
      throw new AudioHttpError(metadata, 'WhatsApp audio lookup failed');
    }
    const { url, mime_type, file_size } = await metadata.json() as {
      url: string;
      mime_type?: string;
      file_size?: number;
    };
    const mime = mime_type?.split(';')[0].trim().toLowerCase() ?? '';
    const extension = AUDIO_EXTENSIONS.get(mime);
    if (!extension || (file_size !== undefined && file_size > AUDIO_MAX_BYTES)) return null;

    const download = new URL(url);
    if (download.origin !== 'https://lookaside.fbsbx.com' || download.username || download.password) {
      throw new Error('Invalid WhatsApp media origin');
    }
    const response = await fetch(download, options);
    if (!response.ok) {
      await response.body?.cancel();
      throw new AudioHttpError(response, 'WhatsApp audio download failed', true);
    }
    if (!response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > AUDIO_MAX_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(new Uint8Array(value));
      }
    } finally {
      reader.releaseLock();
    }
    return size ? new File(chunks, `audio.${extension}`, { type: mime }) : null;
  }

  async verifyCredentials(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
  }): Promise<{ ok: boolean; displayName?: string; error?: string }> {
    if (
      isPlaceholderToken(params.accessToken)
    ) {
      return { ok: true, displayName: 'Token local (modo demo)' };
    }

    const url = new URL(this.authenticatedUrl(params.phoneNumberId, params));
    url.searchParams.set('fields', 'display_phone_number,verified_name');
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${this.token(params.accessToken)}` },
      });
      const payload = (await response.json()) as {
        verified_name?: string;
        display_phone_number?: string;
        error?: { message?: string };
      };
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error?.message ?? `HTTP ${response.status}`,
        };
      }
      return {
        ok: true,
        displayName:
          payload.verified_name ?? payload.display_phone_number ?? undefined,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async sendTextMessage(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    toPhone: string;
    text: string;
  }): Promise<{ messageId?: string; ok: boolean; error?: string }> {
    return this.sendPayload({
      phoneNumberId: params.phoneNumberId,
      accessToken: params.accessToken, appSecretEnc: params.appSecretEnc,
      body: {
        messaging_product: 'whatsapp',
        to: params.toPhone.replace(/\D/g, ''),
        type: 'text',
        text: { body: params.text },
      },
    });
  }

  /**
   * Interactive message whose link opens from a button instead of a raw URL. Free-form, so
   * only inside the 24-hour customer service window. Meta limits: body 1024 characters,
   * button 20, footer 60; the caller must keep `body` and `buttonText` within them.
   */
  async sendCtaUrlMessage(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    toPhone: string;
    body: string;
    buttonText: string;
    url: string;
    footer?: string;
  }): Promise<{ messageId?: string; ok: boolean; error?: string; dryRun?: boolean }> {
    if (isPlaceholderToken(params.accessToken)) {
      return { ok: true, dryRun: true, messageId: `cta_local_${Date.now()}` };
    }
    return this.sendPayload({
      phoneNumberId: params.phoneNumberId,
      accessToken: params.accessToken, appSecretEnc: params.appSecretEnc,
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.toPhone.replace(/\D/g, ''),
        type: 'interactive',
        interactive: {
          type: 'cta_url',
          body: { text: params.body },
          ...(params.footer ? { footer: { text: params.footer.slice(0, 60) } } : {}),
          action: {
            name: 'cta_url',
            parameters: { display_text: params.buttonText, url: params.url },
          },
        },
      },
    });
  }

  /**
   * Sends a photo with caption. The JPEG is uploaded once per phone number and source
   * (`cacheKey`) and its media id reused; `loadJpeg` only runs on a cache miss.
   */
  async sendImageMessage(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    toPhone: string;
    caption: string;
    cacheKey: string;
    loadJpeg: () => Promise<Buffer | null>;
  }): Promise<{ messageId?: string; ok: boolean; error?: string; dryRun?: boolean }> {
    if (isPlaceholderToken(params.accessToken)) {
      return { ok: true, dryRun: true, messageId: `img_local_${Date.now()}` };
    }
    const mediaId = await this.uploadedMediaId(params);
    if (!mediaId) return { ok: false, error: 'image unavailable' };
    return this.sendPayload({
      phoneNumberId: params.phoneNumberId,
      accessToken: params.accessToken, appSecretEnc: params.appSecretEnc,
      body: {
        messaging_product: 'whatsapp',
        to: params.toPhone.replace(/\D/g, ''),
        type: 'image',
        image: { id: mediaId, caption: params.caption.slice(0, 1024) },
      },
    });
  }

  private async uploadedMediaId(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    cacheKey: string;
    loadJpeg: () => Promise<Buffer | null>;
  }): Promise<string | null> {
    const key = `${params.phoneNumberId}:${params.cacheKey}`;
    const cached = this.mediaIds.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.id;

    const jpeg = await params.loadJpeg();
    if (!jpeg) return null;
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'image/jpeg');
    form.append('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'product.jpg');
    try {
      const response = await fetch(this.authenticatedUrl(`${params.phoneNumberId}/media`, params), {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token(params.accessToken)}` },
        body: form,
        signal: AbortSignal.timeout(20_000),
      });
      const payload = (await response.json()) as { id?: string; error?: { message?: string } };
      if (!response.ok || !payload.id) {
        this.logger.warn(`WhatsApp media upload failed: HTTP ${response.status}`);
        return null;
      }
      if (this.mediaIds.size >= MEDIA_ID_CACHE_MAX) {
        this.mediaIds.delete(this.mediaIds.keys().next().value as string);
      }
      this.mediaIds.set(key, { id: payload.id, expiresAt: Date.now() + MEDIA_ID_TTL_MS });
      return payload.id;
    } catch (error) {
      this.logger.warn('WhatsApp media upload unavailable');
      return null;
    }
  }

  listMessageTemplates(
    params: TemplateConnection,
  ): Promise<TemplateListResult<MetaTemplate>> {
    return this.readMessageTemplates(params, 'approved');
  }

  /** Management catalog for the WABA. This operation only reads Graph API data. */
  listMessageTemplateCatalog(
    params: TemplateConnection,
  ): Promise<TemplateListResult<MetaTemplateCatalogEntry>> {
    return this.readMessageTemplates(params, 'catalog');
  }

  private async readMessageTemplates(
    params: TemplateConnection,
    scope: 'approved' | 'catalog',
  ): Promise<TemplateListResult<MetaTemplateCatalogEntry>> {
    const catalog = scope === 'catalog';
    if (
      !/^\d+$/.test(params.wabaId) ||
      isPlaceholderToken(params.accessToken)
    ) {
      return {
        ok: false,
        error:
          'Conecta una cuenta de WhatsApp válida para consultar sus plantillas.',
      };
    }
    const templates: MetaTemplateCatalogEntry[] = [];
    const catalogDeadline = catalog ? AbortSignal.timeout(60_000) : undefined;
    let after: string | undefined;
    const cursors = new Set<string>();
    try {
      do {
        const url = new URL(
          this.authenticatedUrl(`${params.wabaId}/message_templates`, params),
        );
        url.searchParams.set(
          'fields',
          catalog
            ? `${TEMPLATE_FIELDS},quality_score,rejected_reason,last_updated_time`
            : TEMPLATE_FIELDS,
        );
        url.searchParams.set('limit', '100');
        if (after) url.searchParams.set('after', after);
        const requestDeadline = AbortSignal.timeout(15_000);
        const response = await fetch(url, {
          headers: {
            Authorization: `Bearer ${this.token(params.accessToken)}`,
          },
          redirect: 'error',
          signal: catalogDeadline
            ? AbortSignal.any([catalogDeadline, requestDeadline])
            : requestDeadline,
        });
        const payload = (await response.json()) as {
          data?: MetaTemplateCatalogEntry[];
          error?: { code?: number };
          paging?: { next?: string; cursors?: { after?: string } };
        };
        if (!response.ok) {
          return {
            ok: false,
            error: metaSendError(payload.error?.code, response.status),
          };
        }
        if (!Array.isArray(payload.data)) {
          return { ok: false, error: INCOMPLETE_TEMPLATE_CATALOG };
        }
        if (
          catalog &&
          payload.data.some(
            (item) =>
              !item ||
              [
                item.id,
                item.name,
                item.language,
                item.category,
                item.status,
              ].some((value) => typeof value !== 'string' || !value.trim()) ||
              (item.components !== undefined &&
                !Array.isArray(item.components)),
          )
        ) {
          return { ok: false, error: INCOMPLETE_TEMPLATE_CATALOG };
        }
        templates.push(
          ...(catalog
            ? payload.data
            : payload.data.filter((item) => item.status === 'APPROVED')),
        );
        // Rebuild URLs ourselves; never follow a vendor-supplied URL with credentials.
        after = payload.paging?.next
          ? payload.paging.cursors?.after
          : undefined;
        if (
          (catalog &&
            payload.paging?.next &&
            (typeof after !== 'string' || !after.trim())) ||
          (after && cursors.has(after))
        ) {
          return { ok: false, error: INCOMPLETE_TEMPLATE_CATALOG };
        }
        if (after) cursors.add(after);
      } while (after);
      return {
        ok: true,
        templates: catalog
          ? [
              ...new Map(
                templates.map((template) => [template.id, template]),
              ).values(),
            ]
          : templates,
      };
    } catch {
      return {
        ok: false,
        error:
          'No pudimos consultar las plantillas de WhatsApp. Inténtalo de nuevo.',
      };
    }
  }

  async sendTemplateMessage(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    toPhone: string;
    templateName: string;
    languageCode: string;
    bodyParameters?: string[];
    bodyParameterNames?: string[];
  }): Promise<{ messageId?: string; ok: boolean; error?: string; dryRun?: boolean }> {
    const components =
      params.bodyParameters && params.bodyParameters.length
        ? [
            {
              type: 'body',
              parameters: params.bodyParameters.map((text, index) => ({
                type: 'text',
                text,
                ...(params.bodyParameterNames ? { parameter_name: params.bodyParameterNames[index] } : {}),
              })),
            },
          ]
        : undefined;

    // Placeholder tokens cannot hit Graph — persist locally as dry-run success.
    if (
      isPlaceholderToken(params.accessToken)
    ) {
      return {
        ok: true,
        dryRun: true,
        messageId: `tpl_local_${Date.now()}`,
      };
    }

    return this.sendPayload({
      phoneNumberId: params.phoneNumberId,
      accessToken: params.accessToken, appSecretEnc: params.appSecretEnc,
      body: {
        messaging_product: 'whatsapp',
        to: params.toPhone.replace(/\D/g, ''),
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          ...(components ? { components } : {}),
        },
      },
    });
  }

  private async sendPayload(params: {
    phoneNumberId: string;
    accessToken: string;
    appSecretEnc?: string;
    body: Record<string, unknown>;
  }): Promise<{ messageId?: string; ok: boolean; error?: string }> {
    const url = this.authenticatedUrl(`${params.phoneNumberId}/messages`, params);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token(params.accessToken)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params.body),
        signal: AbortSignal.timeout(20_000),
      });

      const payload = (await response.json()) as {
        messages?: Array<{ id: string }>;
        error?: { code?: number };
      };

      if (!response.ok) {
        const error = metaSendError(payload.error?.code, response.status);
        this.logger.warn(`WhatsApp send failed: ${error}`);
        return { ok: false, error };
      }

      const messageId = payload.messages?.[0]?.id;
      if (!messageId) return { ok: false, error: 'WhatsApp no confirmó la aceptación del mensaje. Revisa la conversación antes de volver a enviarlo.' };
      return { ok: true, messageId };
    } catch (error) {
      const message = 'No pudimos enviar el mensaje a WhatsApp.';
      this.logger.error(`WhatsApp send exception: ${message}`);
      return { ok: false, error: message };
    }
  }
}
