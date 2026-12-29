import { BadRequestException } from '@nestjs/common';
import { MarketingAutomationEventType } from '@prisma/client';

const factTypes = {
  customerTier: ['NEW', 'RETURNING', 'VIP'],
  orderStatus: ['CREATED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'],
  cartStatus: ['ACTIVE', 'ABANDONED', 'CONVERTED'],
  productAvailable: 'boolean',
  leadScore: 'score',
  tag: 'tag',
  inSegment: 'boolean',
  hasConsent: 'boolean',
  serviceWindowOpen: 'boolean',
  interactionCount: 'integer',
  variableFlag: 'boolean',
  localMinute: 'minute',
  frequencyCount: 'integer',
  previousEventType: Object.values(MarketingAutomationEventType),
} as const;

type Fact = string | number | boolean;
type Field = keyof typeof factTypes;
export type Facts = Partial<Record<Field, Fact>>;

export const fields = Object.keys(factTypes);
export const operators = ['EQ', 'NEQ', 'GTE', 'LTE'] as const;
export const conditionModes = ['ALL', 'ANY'] as const;

export type ConditionRule = {
  field: string;
  operator: (typeof operators)[number];
  value: Fact;
};
export type Conditions = {
  mode: (typeof conditionModes)[number];
  rules: ConditionRule[];
};

export const defaultConditions: Conditions = { mode: 'ALL', rules: [] };

function validFact(field: string, value: unknown): value is Fact {
  if (!Object.hasOwn(factTypes, field)) return false;
  const type = factTypes[field as Field];
  if (type === 'boolean') return typeof value === 'boolean';
  if (type === 'tag')
    return typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/u.test(value);
  if (type === 'score') {
    return (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 100
    );
  }
  if (type === 'integer' || type === 'minute') {
    return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= (type === 'minute' ? 1439 : 1_000_000)
    );
  }
  return (
    typeof value === 'string' && (type as readonly string[]).includes(value)
  );
}

export function validateFacts(input: Record<string, unknown>): Facts {
  for (const [field, value] of Object.entries(input)) {
    if (!validFact(field, value)) {
      throw new BadRequestException(
        'Hay un dato sintético con campo o valor inválido.',
      );
    }
  }
  return input;
}

export function validateConditions(conditions: Conditions) {
  for (const { field, operator, value } of conditions.rules) {
    if (
      !validFact(field, value) ||
      ((operator === 'GTE' || operator === 'LTE') && typeof value !== 'number')
    ) {
      throw new BadRequestException(
        'La condición tiene un valor u operador incompatible con el campo.',
      );
    }
  }
}

export function evaluateConditions({ mode, rules }: Conditions, facts: Facts) {
  const checks = rules.map(({ field, operator, value }) => {
    const actual = facts[field as Field];
    if (actual === undefined)
      return { field, operator, outcome: 'MISSING' as const };

    let passed: boolean;
    switch (operator) {
      case 'EQ':
        passed = actual === value;
        break;
      case 'NEQ':
        passed = actual !== value;
        break;
      case 'GTE':
        passed =
          typeof actual === 'number' &&
          typeof value === 'number' &&
          actual >= value;
        break;
      case 'LTE':
        passed =
          typeof actual === 'number' &&
          typeof value === 'number' &&
          actual <= value;
        break;
    }
    return {
      field,
      operator,
      outcome: passed ? ('PASSED' as const) : ('FAILED' as const),
    };
  });
  const passes = (check: (typeof checks)[number]) => check.outcome === 'PASSED';
  return {
    passed: mode === 'ALL' ? checks.every(passes) : checks.some(passes),
    checks,
  };
}

export function sameFacts(left: Facts, right: Facts) {
  return fields.every(
    (field) => left[field as Field] === right[field as Field],
  );
}
