import type { Prisma } from '@prisma/client';
import { isDynamicUrlExampleValid } from './marketing-template-meta-payload';
import { templateMarkerPattern } from './marketing-template-validation';

const campaignMediaFormats = ['IMAGE', 'VIDEO', 'DOCUMENT'] as const;
export type CampaignMediaFormat = (typeof campaignMediaFormats)[number];
export type CampaignVariableValue = { key: string; value: string };

type Slot = { key: string; label: string; urlPrefix?: string };
type Part = 'HEADER' | 'BODY';
type Requirements = {
  variables: Slot[];
  mediaFormat: CampaignMediaFormat | null;
  text: Partial<Record<Part, string>>;
  contentAvailable: boolean;
  unsupported: boolean;
};

function object(value: unknown): value is Prisma.JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function campaignContentRequirements(
  template: Prisma.JsonObject,
): Requirements {
  const variables: Slot[] = [];
  const text: Requirements['text'] = {};
  let mediaFormat: CampaignMediaFormat | null = null;
  let unsupported = false;

  for (const part of Array.isArray(template.components)
    ? template.components
    : []) {
    if (
      !object(part) ||
      typeof part.type !== 'string' ||
      !['HEADER', 'BODY', 'FOOTER', 'BUTTONS'].includes(part.type)
    ) {
      unsupported = true;
      continue;
    }
    if (
      part.type === 'HEADER' &&
      typeof part.format === 'string' &&
      part.format !== 'TEXT'
    ) {
      const format = campaignMediaFormats.find(
        (candidate) => candidate === part.format,
      );
      if (format) mediaFormat = format;
      else unsupported = true;
    }
    if (
      (part.type === 'HEADER' || part.type === 'BODY') &&
      typeof part.text === 'string'
    ) {
      const section = part.type;
      text[section] = part.text;
      const keys = new Set(
        [...part.text.matchAll(templateMarkerPattern())].map(
          (match) => match[1],
        ),
      );
      const label = section === 'HEADER' ? 'Encabezado' : 'Cuerpo';
      for (const key of keys) {
        variables.push({
          key: section + ':' + key,
          label: label + ' · ' + key,
        });
      }
      if (/\{\{|\}\}/u.test(part.text.replace(templateMarkerPattern(), '')))
        unsupported = true;
    }
    if (
      part.type === 'FOOTER' &&
      typeof part.text === 'string' &&
      /\{\{|\}\}/u.test(part.text)
    ) {
      unsupported = true;
    }
    if (part.type === 'BUTTONS' && Array.isArray(part.buttons)) {
      for (const [index, button] of part.buttons.entries()) {
        if (
          !object(button) ||
          typeof button.type !== 'string' ||
          !['QUICK_REPLY', 'PHONE_NUMBER', 'URL'].includes(button.type) ||
          (typeof button.text === 'string' && /\{\{|\}\}/u.test(button.text))
        ) {
          unsupported = true;
          continue;
        }
        if (button.type !== 'URL' || typeof button.url !== 'string') continue;
        if (!/\{\{|\}\}/u.test(button.url)) continue;
        const prefix = button.url.replace(/\{\{1\}\}$/u, '');
        if (
          prefix === button.url ||
          !isDynamicUrlExampleValid(prefix, 'sample')
        ) {
          unsupported = true;
          continue;
        }
        variables.push({
          key: 'BUTTON:' + index + ':1',
          label: 'Botón ' + (index + 1) + ' · sufijo',
          urlPrefix: prefix,
        });
      }
    }
  }

  return {
    variables,
    mediaFormat,
    text,
    contentAvailable: typeof text.BODY === 'string' && !!text.BODY.trim(),
    unsupported: unsupported || variables.length > 50,
  };
}

export function validCampaignMediaUrl(value: string): boolean {
  if (
    !/^https:\/\//iu.test(value) ||
    /[\s\\]/u.test(value) ||
    !URL.canParse(value)
  )
    return false;
  const url = new URL(value);
  return !!url.hostname && !url.username && !url.password && !url.hash;
}

export function validateCampaignContent(
  requirements: Requirements,
  variables: Prisma.JsonValue,
  format: CampaignMediaFormat | null,
  url: string | null,
) {
  const issues: { code: string; message: string }[] = [];
  const values = new Map(
    (Array.isArray(variables) ? variables : []).flatMap((entry) =>
      object(entry) &&
      typeof entry.key === 'string' &&
      typeof entry.value === 'string'
        ? [[entry.key, entry.value] as const]
        : [],
    ),
  );
  if (!requirements.contentAvailable)
    issues.push({
      code: 'TEMPLATE_CONTENT_UNAVAILABLE',
      message: 'El catálogo local no contiene el cuerpo de la plantilla.',
    });
  if (requirements.unsupported)
    issues.push({
      code: 'TEMPLATE_CONTENT_UNSUPPORTED',
      message:
        'La plantilla tiene componentes o variables que el constructor aún no admite.',
    });
  const missing = requirements.variables.filter(
    ({ key }) => !values.get(key)?.trim(),
  );
  if (missing.length)
    issues.push({
      code: 'TEMPLATE_VARIABLES_REQUIRED',
      message:
        'Completa las variables de la plantilla. ' +
        missing.map(({ label }) => label).join(', '),
    });
  const invalid = requirements.variables.filter(({ key, urlPrefix }) => {
    const value = values.get(key);
    return (
      value &&
      (/[\r\n\t]|\{\{|\}\}/u.test(value) ||
        (urlPrefix && !isDynamicUrlExampleValid(urlPrefix, value)))
    );
  });
  const keys = new Set(requirements.variables.map(({ key }) => key));
  if (invalid.length || [...values.keys()].some((key) => !keys.has(key)))
    issues.push({
      code: 'TEMPLATE_VARIABLES_INVALID',
      message:
        'Revisa que los valores correspondan a las variables actuales y que los sufijos de enlace sean válidos.',
    });
  if (requirements.mediaFormat && !url)
    issues.push({
      code: 'TEMPLATE_MEDIA_REQUIRED',
      message: 'Indica la URL HTTPS del encabezado multimedia.',
    });
  if (
    (format || url) &&
    (format !== requirements.mediaFormat || !url || !validCampaignMediaUrl(url))
  ) {
    issues.push({
      code: 'TEMPLATE_MEDIA_INVALID',
      message:
        'El formato y la URL del encabezado deben coincidir con la plantilla.',
    });
  }
  const render = (part: Part) =>
    requirements.text[part]?.replace(
      templateMarkerPattern(),
      (_marker, key: string) => values.get(part + ':' + key) ?? '',
    ) ?? null;
  return {
    issues,
    preview: issues.length
      ? null
      : {
          header: render('HEADER'),
          body: render('BODY'),
          mediaFormat: requirements.mediaFormat,
        },
  };
}
