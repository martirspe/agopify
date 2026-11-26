export type MetaTemplate = {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  parameter_format?: string;
  components?: Array<{
    type: string;
    format?: string;
    text?: string;
    buttons?: Array<{ type: string; url?: string }>;
  }>;
};

export type MessageTemplateDefinition = {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  description: string;
  parameterNames: string[];
  namedParameters: boolean;
  unsupportedReason: string | null;
};

/** Only approved assets returned by the conversation's own WABA reach the inbox. */
export function toMessageTemplate(template: MetaTemplate): MessageTemplateDefinition {
  const components = template.components ?? [];
  const body = components.find(item => item.type === 'BODY')?.text ?? '';
  const parameterNames = [...new Set([...body.matchAll(/\{\{(\w+)\}\}/g)].map(match => match[1]))];
  const namedParameters = template.parameter_format === 'NAMED';
  if (!namedParameters) parameterNames.sort((a, b) => Number(a) - Number(b));
  const unsupported = components.some(item => {
    if (item.type === 'BODY' || item.type === 'FOOTER') return false;
    if (item.type === 'HEADER') return item.format !== 'TEXT' || /\{\{/.test(item.text ?? '');
    if (item.type === 'BUTTONS') return !item.buttons || item.buttons.some(button =>
      !['URL', 'PHONE_NUMBER', 'QUICK_REPLY'].includes(button.type) || /\{\{/.test(button.url ?? ''));
    return true;
  });
  return {
    id: template.id, name: template.name, language: template.language,
    category: template.category, body,
    description: `${template.name} (${template.language})`,
    parameterNames, namedParameters,
    unsupportedReason: unsupported || !body
      ? 'Esta plantilla requiere archivos o parámetros de encabezado o botones que aún no admite el buzón. Usa una plantilla de texto.'
      : null,
  };
}

export function renderTemplateBody(template: MessageTemplateDefinition, vars: string[]): string {
  return template.body.replace(/\{\{(\w+)\}\}/g, (_, name: string) => vars[template.parameterNames.indexOf(name)] ?? '');
}
