import { ApiProperty } from '@nestjs/swagger';
import type { MarketingTemplateDraft } from '@prisma/client';

const severities = ['ERROR', 'WARNING', 'RECOMMENDATION'] as const;
const fields = [
  'requestedCategory',
  'header',
  'body',
  'footer',
  'buttons',
  'variableExamples',
] as const;
const formats = ['NAMED', 'POSITIONAL'] as const;

export function templateMarkerPattern() {
  return /\{\{([1-9]\d{0,5}|[a-z][a-z0-9_]{0,63})\}\}/gu;
}

class TemplateValidationIssue {
  @ApiProperty({ enum: severities })
  severity!: (typeof severities)[number];

  @ApiProperty({ enum: fields })
  field!: (typeof fields)[number];

  @ApiProperty()
  code!: string;
}

export class TemplateValidationResult {
  @ApiProperty()
  revision!: number;

  @ApiProperty()
  valid!: boolean;

  @ApiProperty({ enum: formats, nullable: true })
  parameterFormat!: (typeof formats)[number] | null;

  @ApiProperty({ type: [TemplateValidationIssue] })
  issues!: TemplateValidationIssue[];
}

export function validateTemplateDraft(
  draft: Pick<
    MarketingTemplateDraft,
    | 'revision'
    | 'requestedCategory'
    | 'header'
    | 'body'
    | 'footer'
    | 'buttons'
    | 'variableExamples'
  >,
): TemplateValidationResult {
  const issues: TemplateValidationIssue[] = [];
  const add = (
    severity: TemplateValidationIssue['severity'],
    field: TemplateValidationIssue['field'],
    code: string,
  ) => {
    issues.push({ severity, field, code });
  };
  if (draft.requestedCategory === 'AUTHENTICATION') {
    add('ERROR', 'requestedCategory', 'AUTHENTICATION_FORMAT_UNSUPPORTED');
  }
  if (!draft.body.trim()) add('ERROR', 'body', 'BODY_REQUIRED');
  if (/[{}]/u.test(draft.footer ?? '')) {
    add('ERROR', 'footer', 'PLACEHOLDERS_UNSUPPORTED');
  }
  if (
    Array.isArray(draft.buttons) &&
    draft.buttons.some(
      (button) =>
        button &&
        typeof button === 'object' &&
        !Array.isArray(button) &&
        typeof button.text === 'string' &&
        /[{}]/u.test(button.text),
    )
  ) {
    add('ERROR', 'buttons', 'PLACEHOLDERS_UNSUPPORTED');
  }

  const variables = new Set<string>();
  for (const field of ['header', 'body'] as const) {
    const value = draft[field] ?? '';
    const marker = templateMarkerPattern();
    const keys = [...value.matchAll(marker)].map((match) => match[1]);
    if (/[{}]/u.test(value.replace(marker, ''))) {
      add('ERROR', field, 'INVALID_PLACEHOLDER');
    }
    if (field === 'header' && keys.length > 1) {
      add('ERROR', field, 'HEADER_VARIABLE_LIMIT');
    }
    const positions = [...new Set(keys.filter((key) => /^\d/u.test(key)))];
    if (positions.some((key, index) => Number(key) !== index + 1)) {
      add('ERROR', field, 'POSITIONAL_SEQUENCE');
    }
    if (
      field === 'body' &&
      (/^\s*\{\{/u.test(value) || /\}\}\s*$/u.test(value))
    ) {
      add('WARNING', field, 'PLACEHOLDER_AT_EDGE');
    }
    keys.forEach((key) => variables.add(key));
  }

  const positional = [...variables].some((key) => /^\d/u.test(key));
  const named = [...variables].some((key) => /^[a-z]/u.test(key));
  if (named && positional)
    add('ERROR', 'variableExamples', 'MIXED_PARAMETER_FORMAT');

  const examples = new Set<string>();
  if (Array.isArray(draft.variableExamples)) {
    for (const entry of draft.variableExamples) {
      if (
        entry &&
        typeof entry === 'object' &&
        !Array.isArray(entry) &&
        typeof entry.variable === 'string' &&
        typeof entry.value === 'string' &&
        entry.value.trim()
      ) {
        examples.add(entry.variable);
      }
    }
  }
  if ([...variables].some((key) => !examples.has(key))) {
    add('ERROR', 'variableExamples', 'MISSING_VARIABLE_EXAMPLES');
  }
  if ([...examples].some((key) => !variables.has(key))) {
    add('RECOMMENDATION', 'variableExamples', 'UNUSED_VARIABLE_EXAMPLES');
  }

  return {
    revision: draft.revision,
    valid: !issues.some((issue) => issue.severity === 'ERROR'),
    parameterFormat:
      named === positional ? null : named ? 'NAMED' : 'POSITIONAL',
    issues,
  };
}
