import {
  hasSalesPromptEvidence,
  resolveSalesPromptRelease,
  resolveTenantSalesPrompt,
  SALES_PROMPT_RELEASES,
  type SalesPromptRegistry,
} from './sales-prompt-releases';

const evidence = {
  datasetVersion: 'fixture-dataset',
  fixtureVersion: 2,
  caseIds: ['candidate-grounded', 'candidate-disabled'],
};

function registryWithCandidate(): SalesPromptRegistry {
  return {
    ...SALES_PROMPT_RELEASES,
    core: {
      activeVersion: 2,
      releases: {
        ...SALES_PROMPT_RELEASES.core.releases,
        2: {
          renderInstructions: (instructions) => `${instructions}\nFixture v2`,
          approval: {
            kind: 'approved',
            reviewer: 'fixture-reviewer',
            reviewRef: 'fixture-review/42',
            rollbackVersion: 1,
            evidence,
          },
        },
      },
    },
  };
}

function candidateReport() {
  return {
    dataset: 'sales-engine',
    datasetVersion: evidence.datasetVersion,
    promptEvaluation: {
      mode: 'simulated-provider',
      fixtureVersion: evidence.fixtureVersion,
      cases: [
        {
          id: 'candidate-grounded',
          profile: 'core',
          outcome: 'accepted',
          prompt: { id: 'sales_reply.core' as const, version: 2 },
          pass: true,
        },
        {
          id: 'candidate-disabled',
          profile: 'core',
          outcome: 'deterministic',
          prompt: null,
          pass: true,
        },
      ],
    },
  };
}

describe('sales prompt release approval', () => {
  it('limits the approved development cohort to its tenant and environment', () => {
    const select = (tenantId: string, environment: string) =>
      resolveTenantSalesPrompt(
        'core',
        tenantId,
        'openai',
        'gpt-4o-mini',
        SALES_PROMPT_RELEASES,
        environment,
      )?.identity.version;
    expect(select('ago-cohort-dev-test', 'development')).toBe(2);
    expect(select('another-tenant', 'development')).toBe(1);
    expect(select('ago-cohort-dev-test', 'production')).toBe(1);
    expect(select('ago-cohort-dev-test', 'test')).toBe(1);
  });
  it('limits the production pilot to the explicitly configured tenant and conversation', () => {
    const select = (tenantId: string, conversationId: string, environment = 'production', model = 'gpt-4.1-mini') =>
      resolveTenantSalesPrompt('core', tenantId, 'openai', model,
        SALES_PROMPT_RELEASES, environment, {
          tenantId: 'pilot-business', conversationId: 'pilot-thread', currentConversationId: conversationId,
        })?.identity.version;
    expect(select('pilot-business', 'pilot-thread')).toBe(2);
    expect(select('pilot-business', 'different-thread')).toBe(1);
    expect(select('different-business', 'pilot-thread')).toBe(1);
    expect(select('pilot-business', 'pilot-thread', 'test')).toBe(1);
    expect(select('pilot-business', 'pilot-thread', 'production', 'gpt-4o-mini')).toBe(1);
  });
  it('expands the approved production cohort to exactly one configured tenant and supports rollback', () => {
    const select = (tenantId: string, environment = 'production', model = 'gpt-4.1-mini', cohortTenantId = 'pilot-business', provider = 'openai') =>
      resolveTenantSalesPrompt('core', tenantId, provider, model,
        SALES_PROMPT_RELEASES, environment, { cohortTenantId })?.identity.version;
    expect(select('pilot-business')).toBe(2);
    expect(select('another-business')).toBe(1);
    expect(select('pilot-business', 'development')).toBe(1);
    expect(select('pilot-business', 'test')).toBe(1);
    expect(select('pilot-business', 'production', 'gpt-4o-mini')).toBe(1);
    expect(select('pilot-business', 'production', 'gpt-4.1-mini', '')).toBe(1);
    expect(select('pilot-business', 'production', 'gpt-4.1-mini', 'pilot-business', 'other')).toBe(1);
  });
  it('selects approved instructions and returns to the prior implementation on rollback', () => {
    const registry = registryWithCandidate();
    const chosen = resolveSalesPromptRelease('core', registry);
    expect(chosen?.identity.version).toBe(2);
    expect(chosen?.renderInstructions('Fixture')).toBe('Fixture\nFixture v2');
    expect(hasSalesPromptEvidence('core', candidateReport(), registry)).toBe(
      true,
    );

    registry.core.activeVersion = 1;
    const rollback = resolveSalesPromptRelease('core', registry);
    expect(rollback?.identity.version).toBe(1);
    expect(rollback?.renderInstructions('Fixture')).toBe('Fixture');
    expect(hasSalesPromptEvidence('core', candidateReport(), registry)).toBe(
      false,
    );
  });

  it('denies activation of a registered candidate without approval', () => {
    const registry = registryWithCandidate();
    registry.core.releases = {
      2: { renderInstructions: (instructions) => instructions },
    };
    expect(resolveSalesPromptRelease('core', registry)).toBeNull();
    expect(hasSalesPromptEvidence('core', candidateReport(), registry)).toBe(
      false,
    );
  });

  it.each([0, 2, 3])(
    'rejects invalid rollback version %i',
    (rollbackVersion) => {
      const registry = registryWithCandidate();
      const release = registry.core.releases[2];
      if (release?.approval?.kind !== 'approved')
        throw new Error('Invalid test release');
      release.approval.rollbackVersion = rollbackVersion;
      expect(resolveSalesPromptRelease('core', registry)).toBeNull();
    },
  );

  it('requires a reviewer and a review reference', () => {
    const registry = registryWithCandidate();
    const approval = registry.core.releases[2]?.approval;
    if (approval?.kind !== 'approved') throw new Error('Invalid test release');
    approval.reviewer = ' ';
    expect(resolveSalesPromptRelease('core', registry)).toBeNull();
    approval.reviewer = 'fixture-reviewer';
    approval.reviewRef = '';
    expect(resolveSalesPromptRelease('core', registry)).toBeNull();
  });

  it('requires the rollback implementation to be present and approved', () => {
    const registry = registryWithCandidate();
    registry.core.releases = { 2: registry.core.releases[2] };
    expect(resolveSalesPromptRelease('core', registry)).toBeNull();
    registry.core.releases = {
      ...registry.core.releases,
      1: { renderInstructions: (instructions) => instructions },
    };
    expect(resolveSalesPromptRelease('core', registry)).toBeNull();
  });

  it('rejects stale, incomplete or failing evaluation evidence', () => {
    const registry = registryWithCandidate();
    const report = candidateReport();
    expect(
      hasSalesPromptEvidence(
        'core',
        { ...report, datasetVersion: 'stale' },
        registry,
      ),
    ).toBe(false);
    const [grounded, disabled] = report.promptEvaluation.cases;
    report.promptEvaluation.cases = [grounded];
    expect(hasSalesPromptEvidence('core', report, registry)).toBe(false);
    report.promptEvaluation.cases = [{ ...grounded, pass: false }, disabled];
    expect(hasSalesPromptEvidence('core', report, registry)).toBe(false);
    report.promptEvaluation.cases = [
      { ...grounded, prompt: { id: 'sales_reply.core', version: 1 } },
      disabled,
    ];
    expect(hasSalesPromptEvidence('core', report, registry)).toBe(false);
  });
});
