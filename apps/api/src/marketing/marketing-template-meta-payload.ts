type ParameterFormat = 'NAMED' | 'POSITIONAL';

type TemplateButton =
  | { type: 'QUICK_REPLY'; text: string }
  | { type: 'URL'; text: string; destination: string }
  | { type: 'PHONE_NUMBER'; text: string; destination: string };

export type MetaTemplateDraftContent = {
  name: string;
  language: string;
  requestedCategory: 'MARKETING' | 'UTILITY';
  header: string | null;
  body: string;
  footer: string | null;
  buttons: unknown;
  variableExamples: unknown;
  parameterFormat: ParameterFormat | null;
};

type TextExample = {
  example?:
    | { header_text?: string[]; header_text_named_params?: NamedParameter[] }
    | { body_text?: string[][]; body_text_named_params?: NamedParameter[] };
};

type NamedParameter = { param_name: string; example: string };

export type MetaTemplateCreatePayload = {
  name: string;
  language: string;
  category: 'MARKETING' | 'UTILITY';
  parameter_format?: ParameterFormat;
  components: Array<
    | ({ type: 'HEADER'; format: 'TEXT'; text: string } & TextExample)
    | ({ type: 'BODY'; text: string } & TextExample)
    | { type: 'FOOTER'; text: string }
    | {
        type: 'BUTTONS';
        buttons: Array<
          | { type: 'QUICK_REPLY'; text: string }
          | { type: 'URL'; text: string; url: string }
          | { type: 'PHONE_NUMBER'; text: string; phone_number: string }
        >;
      }
  >;
};

const marker = /\{\{([1-9]\d{0,5}|[a-z][a-z0-9_]{0,63})\}\}/gu;

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readExamples(value: unknown): { variable: string; value: string }[] {
  if (!Array.isArray(value)) throw new Error('Template examples are invalid.');
  return value.map((entry) => {
    const example = objectValue(entry);
    if (
      !example ||
      typeof example.variable !== 'string' ||
      typeof example.value !== 'string'
    ) {
      throw new Error('Template examples are invalid.');
    }
    return { variable: example.variable, value: example.value };
  });
}

function readButtons(value: unknown): TemplateButton[] {
  if (!Array.isArray(value)) throw new Error('Template buttons are invalid.');
  return value.map((entry) => {
    const button = objectValue(entry);
    if (!button || typeof button.text !== 'string') {
      throw new Error('Template buttons are invalid.');
    }
    if (button.type === 'QUICK_REPLY') {
      return { type: 'QUICK_REPLY', text: button.text };
    }
    if (
      (button.type === 'URL' || button.type === 'PHONE_NUMBER') &&
      typeof button.destination === 'string'
    ) {
      return {
        type: button.type,
        text: button.text,
        destination: button.destination,
      };
    }
    throw new Error('Template buttons are invalid.');
  });
}

function textExamples(
  text: string,
  field: 'header' | 'body',
  format: ParameterFormat | null,
  values: Map<string, string>,
): TextExample {
  const names = [
    ...new Set([...text.matchAll(marker)].map((match) => match[1])),
  ];
  if (!names.length) return {};
  if (!format || names.some((name) => !values.has(name))) {
    throw new Error('Template text examples are incomplete.');
  }
  const examples = names.map((name) => values.get(name)!);
  if (format === 'POSITIONAL') {
    return field === 'header'
      ? { example: { header_text: examples } }
      : { example: { body_text: [examples] } };
  }
  const named = names.map((name) => ({
    param_name: name,
    example: values.get(name)!,
  }));
  return field === 'header'
    ? { example: { header_text_named_params: named } }
    : { example: { body_text_named_params: named } };
}

/** Builds a local Graph API request body. It performs no network operation. */
export function toMetaTemplateCreatePayload(
  draft: MetaTemplateDraftContent,
): MetaTemplateCreatePayload {
  const examples = new Map(
    readExamples(draft.variableExamples).map(({ variable, value }) => [
      variable,
      value,
    ]),
  );
  const buttons = readButtons(draft.buttons);
  const components: MetaTemplateCreatePayload['components'] = [];
  if (draft.header) {
    components.push({
      type: 'HEADER',
      format: 'TEXT',
      text: draft.header,
      ...textExamples(draft.header, 'header', draft.parameterFormat, examples),
    });
  }
  components.push({
    type: 'BODY',
    text: draft.body,
    ...textExamples(draft.body, 'body', draft.parameterFormat, examples),
  });
  if (draft.footer) components.push({ type: 'FOOTER', text: draft.footer });
  if (buttons.length) {
    components.push({
      type: 'BUTTONS',
      buttons: buttons.map((button) => {
        switch (button.type) {
          case 'QUICK_REPLY':
            return { type: button.type, text: button.text };
          case 'URL':
            return {
              type: button.type,
              text: button.text,
              url: button.destination,
            };
          case 'PHONE_NUMBER':
            return {
              type: button.type,
              text: button.text,
              phone_number: button.destination,
            };
        }
      }),
    });
  }
  return {
    name: draft.name,
    language: draft.language,
    category: draft.requestedCategory,
    ...(draft.parameterFormat && { parameter_format: draft.parameterFormat }),
    components,
  };
}
