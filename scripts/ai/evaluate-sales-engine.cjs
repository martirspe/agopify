/* Run after build: node scripts/ai/evaluate-sales-engine.cjs. No DB, network, secrets or real orders. */
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { Logger } = require('@nestjs/common');
const root = join(__dirname, '../..');
const { createSalesFixture } = require('./sales-evaluation-fixture.cjs');
const { initialSalesState, observeBuyer } = require(join(root, 'apps/api/dist/agent-runtime/sales-state.js'));
const { evaluateSalesTurn, aggregateSalesEvaluations } = require(join(root, 'apps/api/dist/agent-runtime/sales-evaluation.js'));
const { AiModelRouter } = require(join(root, 'apps/api/dist/ai-models/ai-model.router.js'));
const { SYSTEM_SALES_POLICY } = require(join(root, 'apps/api/dist/agent-runtime/sales-context.js'));
const {
  hasSalesPromptEvidence, resolveSalesPromptRelease, resolveSalesPromptCohort,
  SALES_PROMPT_RELEASES, LIVE_DATASET_VERSION, LIVE_CASE_IDS,
} = require(join(root, 'apps/api/dist/agent-runtime/sales-prompt-releases.js'));
const liveDataset = require('../../docs/agent/evals/sales-live.json');
Logger.overrideLogger(false);

function loadDataset() {
  const raw = JSON.parse(
    readFileSync(join(root, 'docs/agent/evals/sales-engine.json'), 'utf8'),
  );
  if (Array.isArray(raw)) {
    return { version: 'legacy', dataset: 'sales-engine', cases: raw };
  }
  if (!raw || !Array.isArray(raw.cases)) {
    throw new Error('Invalid sales-engine dataset shape');
  }
  return raw;
}

async function main() {
  const dataset = loadDataset();
  const cases = [];
  const promptCases = [];
  const cohortCases = [];
  const profiles = ['core'];
  for (const profile of profiles) {
    const ids = liveDataset.cases.filter(item => item.profile === profile).map(item => item.id);
    if (liveDataset.version !== LIVE_DATASET_VERSION || ids.length !== LIVE_CASE_IDS[profile].length ||
        !LIVE_CASE_IDS[profile].every(id => ids.includes(id))) {
      throw new Error('Live evaluation dataset mismatch');
    }
  }
  const cohorts = profiles.filter(profile => SALES_PROMPT_RELEASES[profile].cohort);
  const promptEvaluation = dataset.promptEvaluation;
  if (!promptEvaluation?.cases?.length) throw new Error('Missing prompt evaluation cases');
  const fixtures = [
    ...dataset.cases.map((fixture) => ({ fixture })),
    ...promptEvaluation.cases.map((fixture) => ({ fixture, evaluatePrompt: true })),
    ...promptEvaluation.cases.filter(fixture => cohorts.includes(fixture.profile)).map(fixture => ({
      fixture, evaluatePrompt: true, cohort: SALES_PROMPT_RELEASES[fixture.profile].cohort,
    })),
  ];
  for (const { fixture, evaluatePrompt, cohort } of fixtures) {
    if (fixture.integration) {
      cases.push({
        id: fixture.id,
        integration: fixture.integration,
        metrics: null,
      });
      continue;
    }
    const config = {
      get: (key, fallback) => {
        if (evaluatePrompt && key === 'OPENAI_API_KEY') return 'offline-fixture';
        if (evaluatePrompt && key === 'SALES_MODEL_PROVIDER') return 'fixture';
        return fallback;
      },
    };
    const requests = [];
    const router = evaluatePrompt ? new AiModelRouter(config, [{
      id: 'fixture',
      getCapabilities: () => ({
        provider: 'fixture', chat: true, structuredJson: true, tools: false, streaming: false,
      }),
      async generate(request) {
        requests.push(request);
        if (fixture.scenario === 'unavailable') throw new Error('Fixture provider unavailable');
        const price = fixture.scenario === 'invented-price' ? '1.00' : '150.00';
        return {
          provider: 'fixture',
          model: 'fixture',
          message: {
            role: 'assistant',
            content: JSON.stringify({
              replyText: `Zapatilla negra Uno cuesta S/ ${price}.`,
              productNames: ['Zapatilla negra Uno'],
              escalate: false,
              usedCatalog: true,
            }),
          },
        };
      },
    }]) : undefined;
    const { runtime, catalog } = createSalesFixture(fixture, config, router, cohort?.version);
    let state = initialSalesState();
    for (const [i, text] of (fixture.history ?? []).entries())
      state = observeBuyer(state, text, `fixture-${i}`);
    if (fixture.recommended) state.recommendedProductIds = fixture.recommended;
    if (fixture.selected) state.selectedProduct = { productId: fixture.selected };
    const history = (fixture.agentHistory ?? []).map((text) => ({
      role: 'agent',
      text,
    }));
    const result = await runtime.generateReply({
      tenantId: 'fixture',
      inboundText: evaluatePrompt ? 'Precio de Zapatilla negra Uno' : fixture.text,
      mode: 'playground',
      salesState: state,
      history,
      allowAi: Boolean(evaluatePrompt && fixture.scenario !== 'disabled'),
    });
    if (evaluatePrompt) {
      const expectedPrompt = cohort
        ? { id: `sales_reply.${fixture.profile}`, version: cohort.version }
        : promptEvaluation.releases[fixture.profile];
      const prompt = result.trace?.prompt ?? null;
      const outcome = result.usedAi ? 'accepted' : requests.length ? 'fallback' : 'deterministic';
      const shouldGenerate = fixture.outcome !== 'deterministic';
      const request = requests[0];
      const checks = {
        outcome: outcome === fixture.outcome,
        prompt: shouldGenerate
          ? Boolean(expectedPrompt) && prompt?.id === expectedPrompt.id && prompt?.version === expectedPrompt.version
          : prompt === null,
        generation: shouldGenerate
          ? requests.length === 1 && request.task === 'sales_reply' && request.jsonObject === true &&
            request.messages[0]?.content.startsWith(SYSTEM_SALES_POLICY) === (fixture.profile === 'core')
          : requests.length === 0,
        groundedPrice: result.replyText.includes('S/ 150.00') && !result.replyText.includes('S/ 1.00'),
      };
      const results = cohort ? cohortCases : promptCases;
      results.push({
        id: fixture.id,
        profile: fixture.profile,
        expectedPrompt: shouldGenerate ? expectedPrompt ?? null : null,
        prompt,
        outcome,
        checks,
        pass: Object.values(checks).every(Boolean),
      });
      continue;
    }
    const metrics = evaluateSalesTurn(result, catalog, fixture.expected);
    cases.push({ id: fixture.id, metrics });
  }
  const report = {
    mode: 'deterministic-offline',
    datasetVersion: dataset.version ?? null,
    dataset: dataset.dataset ?? 'sales-engine',
    fixtureCount: dataset.cases.length,
    runtimeCases: cases.filter((c) => c.metrics).length,
    integrationCases: cases.filter((c) => !c.metrics).length,
    metrics: aggregateSalesEvaluations(
      cases.flatMap((c) => (c.metrics ? [c.metrics] : [])),
    ),
    cases,
    promptEvaluation: {
      mode: 'simulated-provider',
      fixtureVersion: promptEvaluation.version,
      cases: promptCases,
    },
  };
  report.promptEvaluation.approvals = profiles.map((profile) => {
    const release = resolveSalesPromptRelease(profile);
    return {
      profile,
      prompt: release?.identity ?? null,
      approval: release?.approval ?? null,
      pass: hasSalesPromptEvidence(profile, report),
    };
  });
  if (cohorts.length) {
    const candidateReport = {
      ...report,
      promptEvaluation: { ...report.promptEvaluation, cases: cohortCases },
    };
    report.promptEvaluation.cohorts = cohorts.map(profile => {
      const cohort = SALES_PROMPT_RELEASES[profile].cohort;
      const candidate = resolveSalesPromptCohort(profile);
      const production = cohort.productionEvidence ? resolveSalesPromptCohort(profile, undefined, true) : null;
      return {
        profile, version: cohort.version, reportDigest: cohort.reportDigest,
        cases: cohortCases.filter(item => item.profile === profile),
        productionReportDigest: cohort.productionEvidence?.reportDigest ?? null,
        pass: Boolean(candidate && (!cohort.productionEvidence || production) &&
          hasSalesPromptEvidence(profile, candidateReport, undefined, cohort.version)),
      };
    });
  }
  const reportPath = join(root, 'docs/agent/evals/sales-engine-report.json');
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  const failures = cases.filter(
    (c) =>
      c.metrics &&
      Object.entries(c.metrics).some(([name, score]) =>
        ['repeated_question_rate', 'hallucination_rate'].includes(name)
          ? score !== 0
          : score !== 1,
      ),
  );
  const failedIds = [...failures, ...promptCases.filter((fixture) => !fixture.pass)]
    .map((fixture) => fixture.id);
  failedIds.push(...report.promptEvaluation.approvals
    .filter((approval) => !approval.pass)
    .map((approval) => `prompt-approval:${approval.profile}`));
  failedIds.push(...(report.promptEvaluation.cohorts ?? [])
    .filter(cohort => !cohort.pass)
    .map(cohort => `cohort-approval:${cohort.profile}`));
  if (failedIds.length) {
    process.stderr.write(
      `Evaluation failed: ${failedIds.join(', ')}\n`,
    );
    process.exitCode = 1;
  }
}
main().catch((error) => {
  process.stderr.write(`Evaluation failed: ${error.name}\n`);
  process.exitCode = 1;
});
