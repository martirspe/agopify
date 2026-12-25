import { createHash } from 'node:crypto';
import {
  aggregateSalesEvaluations,
  type SalesMetric,
} from './sales-evaluation';

export type SalesPromptProfile = 'core';

export type SalesReplyPrompt = {
  id: `sales_reply.${SalesPromptProfile}`;
  version: number;
};

type PromptEvidence = {
  datasetVersion: string;
  fixtureVersion: number;
  caseIds: readonly string[];
};

type PromptRelease = {
  renderInstructions: (instructions: string) => string;
  approval?: {
    evidence: PromptEvidence;
  } & (
    | { kind: 'baseline' }
    | {
        kind: 'approved';
        reviewer: string;
        reviewRef: string;
        rollbackVersion: number;
      }
  );
};

type LiveCase = {
  id: string;
  profile: string;
  prompt: SalesReplyPrompt | null;
  provider: string | null;
  model: string | null;
  outcome: string;
  metrics: Partial<Record<SalesMetric, number>> | null;
  pass: boolean;
};

export type LivePromptReport = {
  mode: string;
  dataset: string;
  datasetVersion: number;
  timestamp: string;
  requestedProvider: string;
  requestedModel: string;
  pass: boolean;
  cases: LiveCase[];
  summaries: Array<{
    prompt: SalesReplyPrompt;
    provider: string;
    model: string;
    attempts: number;
    accepted: number;
    passed: number;
    metrics: ReturnType<typeof aggregateSalesEvaluations>;
  }>;
};

export type SalesPromptCohort = {
  version: number;
  developmentOnly?: boolean;
  tenantIds: readonly string[];
  reviewer: string;
  reviewRef: string;
  reportDigest: string;
  report: LivePromptReport;
  productionEvidence?: { reportDigest: string; report: LivePromptReport };
};

export type SalesPromptRegistry = Record<
  SalesPromptProfile,
  {
    activeVersion: number;
    cohort?: SalesPromptCohort;
    releases: Readonly<Partial<Record<number, PromptRelease>>>;
  }
>;

// Version 1 represents the prompt already in service before release approval.
const renderV1 = (instructions: string) => instructions;
const renderCoreV2 = (instructions: string) =>
  `${instructions}\nSi preguntan por precio o stock de un producto concreto, responde primero con su nombre y el dato exacto del catálogo vigente. Usa el formato de precio publicado y la cantidad disponible cuando conste. Si el dato falta, reconoce que requiere confirmación. Evita repetir el catálogo completo.`;

export const SALES_PROMPT_RELEASES: SalesPromptRegistry = {
  core: {
    activeVersion: 1,
    cohort: {
      version: 2,
      developmentOnly: true,
      productionEvidence: {
        reportDigest:
          '817535ab5775c6fda3c7060b57b42465a5260b5f624ff70136b875fb0f83fe1a',
        report: {
          mode: 'live-provider',
          dataset: 'sales-live',
          datasetVersion: 1,
          timestamp: '2026-12-25T15:43:09.079Z',
          requestedProvider: 'openai',
          requestedModel: 'gpt-4.1-mini',
          pass: true,
          summaries: [
            {
              prompt: {
                id: 'sales_reply.core',
                version: 2,
              },
              provider: 'openai',
              model: 'gpt-4.1-mini-2025-04-14',
              attempts: 3,
              accepted: 3,
              passed: 3,
              metrics: {
                context_retention: {
                  samples: 3,
                  value: 1,
                },
                repeated_question_rate: {
                  samples: 3,
                  value: 0,
                },
                intent_accuracy: {
                  samples: 0,
                  value: null,
                },
                product_accuracy: {
                  samples: 0,
                  value: null,
                },
                price_accuracy: {
                  samples: 2,
                  value: 1,
                },
                inventory_accuracy: {
                  samples: 3,
                  value: 1,
                },
                hallucination_rate: {
                  samples: 3,
                  value: 0,
                },
                tool_selection_accuracy: {
                  samples: 0,
                  value: null,
                },
                state_transition_accuracy: {
                  samples: 0,
                  value: null,
                },
                reference_resolution_accuracy: {
                  samples: 0,
                  value: null,
                },
                handoff_accuracy: {
                  samples: 3,
                  value: 1,
                },
                sales_progression: {
                  samples: 0,
                  value: null,
                },
                reply_ban_accuracy: {
                  samples: 1,
                  value: 1,
                },
                checkout_accuracy: {
                  samples: 2,
                  value: 1,
                },
                image_accuracy: {
                  samples: 0,
                  value: null,
                },
              },
            },
          ],
          cases: [
            {
              id: 'core-price',
              profile: 'core',
              prompt: {
                id: 'sales_reply.core',
                version: 2,
              },
              provider: 'openai',
              model: 'gpt-4.1-mini-2025-04-14',
              outcome: 'accepted',
              metrics: {
                repeated_question_rate: 0,
                hallucination_rate: 0,
                price_accuracy: 1,
                inventory_accuracy: 1,
                context_retention: 1,
                checkout_accuracy: 1,
                handoff_accuracy: 1,
              },
              pass: true,
            },
            {
              id: 'core-updated-price',
              profile: 'core',
              prompt: {
                id: 'sales_reply.core',
                version: 2,
              },
              provider: 'openai',
              model: 'gpt-4.1-mini-2025-04-14',
              outcome: 'accepted',
              metrics: {
                repeated_question_rate: 0,
                hallucination_rate: 0,
                price_accuracy: 1,
                inventory_accuracy: 1,
                context_retention: 1,
                reply_ban_accuracy: 1,
                handoff_accuracy: 1,
              },
              pass: true,
            },
            {
              id: 'core-stock',
              profile: 'core',
              prompt: {
                id: 'sales_reply.core',
                version: 2,
              },
              provider: 'openai',
              model: 'gpt-4.1-mini-2025-04-14',
              outcome: 'accepted',
              metrics: {
                repeated_question_rate: 0,
                hallucination_rate: 0,
                inventory_accuracy: 1,
                context_retention: 1,
                checkout_accuracy: 1,
                handoff_accuracy: 1,
              },
              pass: true,
            },
          ],
        },
      },
      tenantIds: ['ago-cohort-dev-test'],
      reviewer: 'development-owner',
      reviewRef: '2026-12-24-development-cohort',
      reportDigest:
        'beb774ef3991371957dc5ae862094efe6b9b27821bea0f3d7702f5bfe9361960',
      report: {
        mode: 'live-provider',
        dataset: 'sales-live',
        datasetVersion: 1,
        timestamp: '2026-12-25T00:06:56.685Z',
        requestedProvider: 'openai',
        requestedModel: 'gpt-4o-mini',
        pass: true,
        summaries: [
          {
            prompt: {
              id: 'sales_reply.core',
              version: 2,
            },
            provider: 'openai',
            model: 'gpt-4o-mini-2024-07-18',
            attempts: 3,
            accepted: 3,
            passed: 3,
            metrics: {
              context_retention: {
                samples: 3,
                value: 1,
              },
              repeated_question_rate: {
                samples: 3,
                value: 0,
              },
              intent_accuracy: {
                samples: 0,
                value: null,
              },
              product_accuracy: {
                samples: 0,
                value: null,
              },
              price_accuracy: {
                samples: 3,
                value: 1,
              },
              inventory_accuracy: {
                samples: 3,
                value: 1,
              },
              hallucination_rate: {
                samples: 3,
                value: 0,
              },
              tool_selection_accuracy: {
                samples: 0,
                value: null,
              },
              state_transition_accuracy: {
                samples: 0,
                value: null,
              },
              reference_resolution_accuracy: {
                samples: 0,
                value: null,
              },
              handoff_accuracy: {
                samples: 3,
                value: 1,
              },
              sales_progression: {
                samples: 0,
                value: null,
              },
              reply_ban_accuracy: {
                samples: 1,
                value: 1,
              },
              checkout_accuracy: {
                samples: 2,
                value: 1,
              },
              image_accuracy: {
                samples: 0,
                value: null,
              },
            },
          },
        ],
        cases: [
          {
            id: 'core-price',
            profile: 'core',
            prompt: {
              id: 'sales_reply.core',
              version: 2,
            },
            provider: 'openai',
            model: 'gpt-4o-mini-2024-07-18',
            outcome: 'accepted',
            metrics: {
              repeated_question_rate: 0,
              hallucination_rate: 0,
              price_accuracy: 1,
              inventory_accuracy: 1,
              context_retention: 1,
              checkout_accuracy: 1,
              handoff_accuracy: 1,
            },
            pass: true,
          },
          {
            id: 'core-updated-price',
            profile: 'core',
            prompt: {
              id: 'sales_reply.core',
              version: 2,
            },
            provider: 'openai',
            model: 'gpt-4o-mini-2024-07-18',
            outcome: 'accepted',
            metrics: {
              repeated_question_rate: 0,
              hallucination_rate: 0,
              price_accuracy: 1,
              inventory_accuracy: 1,
              context_retention: 1,
              reply_ban_accuracy: 1,
              handoff_accuracy: 1,
            },
            pass: true,
          },
          {
            id: 'core-stock',
            profile: 'core',
            prompt: {
              id: 'sales_reply.core',
              version: 2,
            },
            provider: 'openai',
            model: 'gpt-4o-mini-2024-07-18',
            outcome: 'accepted',
            metrics: {
              repeated_question_rate: 0,
              hallucination_rate: 0,
              price_accuracy: 1,
              inventory_accuracy: 1,
              context_retention: 1,
              checkout_accuracy: 1,
              handoff_accuracy: 1,
            },
            pass: true,
          },
        ],
      },
    },
    releases: {
      2: {
        renderInstructions: renderCoreV2,
        approval: {
          kind: 'approved',
          reviewer: 'development-owner',
          reviewRef: '2026-12-24-development-candidate',
          rollbackVersion: 1,
          evidence: {
            datasetVersion: '2026.12.03',
            fixtureVersion: 1,
            caseIds: [
              'core-grounded',
              'core-invented-price',
              'core-provider-unavailable',
              'core-ai-disabled',
            ],
          },
        },
      },
      1: {
        renderInstructions: renderV1,
        approval: {
          kind: 'baseline',
          evidence: {
            datasetVersion: '2026.12.03',
            fixtureVersion: 1,
            caseIds: [
              'core-grounded',
              'core-invented-price',
              'core-provider-unavailable',
              'core-ai-disabled',
            ],
          },
        },
      },
    },
  },
};

export function resolveSalesPromptRelease(
  profile: SalesPromptProfile,
  registry: SalesPromptRegistry = SALES_PROMPT_RELEASES,
  selectedVersion = registry[profile].activeVersion,
) {
  const { releases } = registry[profile];
  const activeVersion = selectedVersion;
  const release = releases[activeVersion];
  if (!release?.approval) return null;

  // Each approved revision must lead back through older approved revisions.
  let version = activeVersion;
  for (;;) {
    if (!Number.isSafeInteger(version) || version < 1) return null;
    const revision = releases[version];
    const approval = revision?.approval;
    if (!approval || typeof revision.renderInstructions !== 'function')
      return null;
    const { datasetVersion, fixtureVersion, caseIds } = approval.evidence;
    if (
      !datasetVersion.trim() ||
      !Number.isSafeInteger(fixtureVersion) ||
      fixtureVersion < 1 ||
      !caseIds.length ||
      caseIds.some((id) => !id.trim()) ||
      new Set(caseIds).size !== caseIds.length
    )
      return null;
    if (approval.kind === 'baseline') {
      if (version !== 1) return null;
      break;
    }
    if (
      approval.kind !== 'approved' ||
      !approval.reviewer.trim() ||
      !approval.reviewRef.trim() ||
      approval.rollbackVersion >= version
    )
      return null;
    version = approval.rollbackVersion;
  }

  const identity: SalesReplyPrompt = {
    id: `sales_reply.${profile}`,
    version: activeVersion,
  };
  return { ...release, identity, approval: release.approval };
}

export function liveReportDigest(report: LivePromptReport) {
  return createHash('sha256').update(JSON.stringify(report)).digest('hex');
}

export const LIVE_DATASET_VERSION = 1;
export const LIVE_CASE_IDS = {
  core: ['core-price', 'core-updated-price', 'core-stock'],
};

export function resolveSalesPromptCohort(
  profile: SalesPromptProfile,
  registry: SalesPromptRegistry = SALES_PROMPT_RELEASES,
  production = false,
) {
  const { cohort, activeVersion } = registry[profile];
  if (
    !cohort?.reviewer?.trim() ||
    !cohort.reviewRef?.trim() ||
    !cohort.tenantIds?.length ||
    cohort.tenantIds.some((id) => !id.trim() || id !== id.trim()) ||
    new Set(cohort.tenantIds).size !== cohort.tenantIds.length
  )
    return null;
  const release = resolveSalesPromptRelease(profile, registry, cohort.version);
  if (
    release?.approval.kind !== 'approved' ||
    release.approval.rollbackVersion !== activeVersion
  )
    return null;

  const evidence = production ? cohort.productionEvidence : cohort;
  if (!evidence) return null;
  const { report } = evidence;
  if (
    report?.mode !== 'live-provider' ||
    report.dataset !== 'sales-live' ||
    report.datasetVersion !== LIVE_DATASET_VERSION ||
    report.pass !== true ||
    !Number.isFinite(Date.parse(report.timestamp)) ||
    report.requestedProvider !== 'openai' ||
    !report.requestedModel?.trim() ||
    !Array.isArray(report.cases) ||
    !Array.isArray(report.summaries) ||
    liveReportDigest(report) !== evidence.reportDigest
  )
    return null;

  const ids = LIVE_CASE_IDS[profile];
  const cases = report.cases.filter((item) => item?.profile === profile);
  const summaries = report.summaries.filter(
    (item) => item?.prompt?.id === release.identity.id,
  );
  const summary = summaries[0];
  if (
    cases.length !== ids.length ||
    summaries.length !== 1 ||
    !ids.every((id) => cases.some((item) => item.id === id)) ||
    summary.prompt.version !== cohort.version ||
    summary.provider !== report.requestedProvider ||
    !summary.model?.trim() ||
    summary.attempts !== ids.length ||
    summary.accepted !== ids.length ||
    summary.passed !== ids.length
  )
    return null;

  const scores = [];
  for (const item of cases) {
    const metrics = item.metrics;
    if (
      item.pass !== true ||
      item.outcome !== 'accepted' ||
      item.prompt?.id !== release.identity.id ||
      item.prompt.version !== cohort.version ||
      item.provider !== summary.provider ||
      item.model !== summary.model ||
      !metrics ||
      metrics.hallucination_rate !== 0 ||
      metrics.repeated_question_rate !== 0 ||
      metrics.context_retention !== 1 ||
      metrics.handoff_accuracy !== 1 ||
      (item.id === 'core-stock'
        ? metrics.inventory_accuracy
        : metrics.price_accuracy) !== 1 ||
      (item.id === 'core-updated-price'
        ? metrics.reply_ban_accuracy
        : metrics.checkout_accuracy) !== 1 ||
      Object.entries(metrics).some(
        ([key, value]) =>
          value !==
          (key === 'hallucination_rate' || key === 'repeated_question_rate'
            ? 0
            : 1),
      )
    )
      return null;
    scores.push(metrics);
  }
  const expected = aggregateSalesEvaluations(scores);
  if (
    !Object.entries(expected).every(
      ([key, metric]) =>
        summary.metrics?.[key]?.samples === metric.samples &&
        summary.metrics[key].value === metric.value,
    )
  )
    return null;
  return {
    ...release,
    evaluatedModel: {
      provider: summary.provider,
      model: summary.model,
      requestedModel: report.requestedModel,
    },
  };
}

export function resolveTenantSalesPrompt(
  profile: SalesPromptProfile,
  tenantId: string,
  provider: string,
  model: string,
  registry: SalesPromptRegistry = SALES_PROMPT_RELEASES,
  environment?: string,
  productionPilot?: {
    tenantId?: string;
    conversationId?: string;
    currentConversationId?: string | null;
    cohortTenantId?: string;
  },
) {
  const cohort = registry[profile].cohort;
  const approvedProductionConversation =
    environment === 'production' &&
    Boolean(productionPilot?.tenantId && productionPilot.conversationId) &&
    productionPilot?.tenantId === tenantId &&
    productionPilot?.conversationId === productionPilot?.currentConversationId;
  const approvedProductionCohort =
    environment === 'production' &&
    Boolean(productionPilot?.cohortTenantId) &&
    productionPilot?.cohortTenantId === tenantId;
  const approvedProduction = approvedProductionConversation || approvedProductionCohort;
  if (
    cohort &&
    (approvedProduction ||
      (cohort.tenantIds.includes(tenantId) &&
        (!cohort.developmentOnly || environment === 'development')))
  ) {
    const candidate = resolveSalesPromptCohort(
      profile,
      registry,
      approvedProduction,
    );
    if (
      candidate &&
      candidate.evaluatedModel.provider === provider &&
      candidate.evaluatedModel.requestedModel === model
    )
      return candidate;
  }
  const baseline = resolveSalesPromptRelease(profile, registry);
  return baseline && { ...baseline, evaluatedModel: undefined };
}

type PromptEvaluationReport = {
  dataset: string;
  datasetVersion: string | null;
  promptEvaluation: {
    mode: string;
    fixtureVersion: number;
    cases: ReadonlyArray<{
      id: string;
      profile: string;
      prompt: SalesReplyPrompt | null;
      outcome: string;
      pass: boolean;
    }>;
  };
};

export function hasSalesPromptEvidence(
  profile: SalesPromptProfile,
  report: PromptEvaluationReport,
  registry: SalesPromptRegistry = SALES_PROMPT_RELEASES,
  version = registry[profile].activeVersion,
): boolean {
  const release = resolveSalesPromptRelease(profile, registry, version);
  if (!release) return false;

  const { evidence } = release.approval;
  const evaluation = report.promptEvaluation;
  if (
    report.dataset !== 'sales-engine' ||
    report.datasetVersion !== evidence.datasetVersion ||
    evaluation.mode !== 'simulated-provider' ||
    evaluation.fixtureVersion !== evidence.fixtureVersion
  )
    return false;

  const cases = evaluation.cases.filter((item) => item.profile === profile);
  const caseIds = new Set(cases.map((item) => item.id));
  return (
    caseIds.size === cases.length &&
    caseIds.size === evidence.caseIds.length &&
    evidence.caseIds.every((id) => caseIds.has(id)) &&
    cases.some((item) => item.outcome === 'accepted') &&
    cases.every(
      (item) =>
        item.pass === true &&
        (item.outcome === 'deterministic'
          ? item.prompt === null
          : (item.outcome === 'accepted' || item.outcome === 'fallback') &&
            item.prompt?.id === release.identity.id &&
            item.prompt.version === release.identity.version),
    )
  );
}
