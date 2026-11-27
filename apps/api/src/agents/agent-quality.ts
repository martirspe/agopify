import type { SalesAgent } from '@prisma/client';

/** Business context (75) + published FAQ (25). Optional personalization is not required. */
export const AGENT_QUALITY_MAX = 100;

type QualityKey =
  | 'name'
  | 'companyName'
  | 'companyDescription';

type QualityField = {
  key: QualityKey;
  points: number;
  hint: string;
  minLength?: number;
};

const QUALITY_FIELDS: QualityField[] = [
  { key: 'name', points: 20, hint: 'Ponle un nombre memorable al vendedor', minLength: 2 },
  { key: 'companyName', points: 15, hint: 'Indica el nombre del negocio', minLength: 2 },
  {
    key: 'companyDescription',
    points: 40,
    hint: 'Describe qué vende el negocio',
    minLength: 20,
  },
];

export type AgentQualityExtras = {
  publishedFaqs?: number;
  activeJourneys?: number;
  draftFaqs?: number;
};

export type AgentQuality = {
  score: number;
  max: number;
  completedFields: number;
  totalFields: number;
  missingHints: string[];
};

export function computeAgentQuality(
  agent: Pick<SalesAgent, QualityKey>,
  extras: AgentQualityExtras = {},
): AgentQuality {
  let score = 0;
  let completedFields = 0;
  const missingHints: string[] = [];

  for (const field of QUALITY_FIELDS) {
    const value = agent[field.key];
    const text = typeof value === 'string' ? value.trim() : '';
    const min = field.minLength ?? 1;
    if (text.length >= min) {
      score += field.points;
      completedFields += 1;
    } else {
      missingHints.push(field.hint);
    }
  }

  const publishedFaqs = extras.publishedFaqs ?? 0;
  const draftFaqs = extras.draftFaqs ?? 0;
  const totalFields = QUALITY_FIELDS.length + 1;

  if (publishedFaqs > 0) {
    score += 25;
    completedFields += 1;
  } else {
    missingHints.push('Publica al menos 1 FAQ aprobada para políticas reales');
  }


  if (draftFaqs > 0) {
    missingHints.unshift(
      `Revisa ${draftFaqs} FAQ${draftFaqs === 1 ? '' : 's'} en borrador (import)`,
    );
  }

  return {
    score: Math.min(score, AGENT_QUALITY_MAX),
    max: AGENT_QUALITY_MAX,
    completedFields,
    totalFields,
    missingHints: missingHints.slice(0, 4),
  };
}
