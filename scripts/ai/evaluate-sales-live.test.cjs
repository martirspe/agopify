const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Logger } = require("@nestjs/common");
const { evaluateLive } = require("./evaluate-sales-live.cjs");
const { createSalesFixture } = require("./sales-evaluation-fixture.cjs");
const {
  AiModelRouter,
} = require("../../apps/api/dist/ai-models/ai-model.router.js");
const {
  OpenAiChatProvider,
} = require("../../apps/api/dist/ai-models/openai-chat.provider.js");
const {
  initialSalesState,
} = require("../../apps/api/dist/agent-runtime/sales-state.js");
const {
  SALES_PROMPT_RELEASES,
  liveReportDigest,
  resolveSalesPromptCohort,
} = require("../../apps/api/dist/agent-runtime/sales-prompt-releases.js");
Logger.overrideLogger(false);

function completion(replyText) {
  const content = JSON.stringify({
    replyText,
    productNames: ["Zapatilla negra Uno"],
    usedCatalog: true,
    escalate: false,
  });
  return Response.json({
    model: "fixture-snapshot",
    choices: [{ message: { role: "assistant", content } }],
  });
}

test("attributes quality to the observed model and the active prompt", async (t) => {
  const replies = [
    "Zapatilla negra Uno cuesta S/ 150.00.",
    "Zapatilla negra Uno cuesta S/ 179.50.",
    "Tenemos 2 unidades de Zapatilla negra Uno en stock.",
    "Zapatilla negra Uno cuesta S/ 150.00.",
  ];
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/chat/completions");
    assert.equal(JSON.parse(options.body).model, "fixture-alias");
    return completion(replies.shift());
  });
  const report = await evaluateLive("fixture-key", "fixture-alias");
  assert.equal(fetch.mock.callCount(), 3);
  assert.equal(report.pass, true);
  assert.equal(report.summaries.length, 1);
  assert.equal(report.summaries[0].metrics.price_accuracy.samples, 2);
  assert.equal(report.summaries[0].metrics.inventory_accuracy.samples, 1);
  assert.ok(
    report.cases.every(
      (item) => item.model === "fixture-snapshot" && item.provider === "openai",
    ),
  );
  assert.doesNotMatch(
    JSON.stringify(report),
    /fixture-key|Zapatilla negra Uno/,
  );
});

test("excludes deterministic fallbacks from model metrics and fails the run", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    completion("Zapatilla negra Uno cuesta S/ 1.00."),
  );
  const report = await evaluateLive("fixture-key");
  assert.equal(report.pass, false);
  assert.equal(report.cases[0].outcome, "fallback");
  assert.equal(report.cases[0].model, "fixture-snapshot");
  assert.equal(report.cases[0].metrics, null);
  assert.equal(report.summaries[0].metrics.price_accuracy.samples, 0);
  assert.equal(report.cases.at(-1).metrics, null);
});

test("records unavailable responses without claiming a model answered", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 503 }),
  );
  const report = await evaluateLive("fixture-key");
  assert.equal(report.pass, false);
  assert.ok(
    report.cases.every((item) => item.model === null && item.metrics === null),
  );
});

test("requires a key before any network call", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response());
  await assert.rejects(evaluateLive(" "), /OPENAI_API_KEY/);
  assert.equal(fetch.mock.callCount(), 0);
});

test("evaluates the candidate, approves a tenant cohort and rolls back", async (t) => {
  const baseline = SALES_PROMPT_RELEASES.core;
  t.after(() => {
    SALES_PROMPT_RELEASES.core = baseline;
  });
  const core = {
    ...baseline,
    releases: {
      ...baseline.releases,
      2: {
        renderInstructions: (text) => text + "\nCandidate instructions",
        approval: {
          kind: "approved",
          reviewer: "test",
          reviewRef: "test/1",
          rollbackVersion: 1,
          evidence: baseline.releases[1].approval.evidence,
        },
      },
    },
  };
  SALES_PROMPT_RELEASES.core = core;
  const replies = [
    "Zapatilla negra Uno cuesta S/ 150.00.",
    "Zapatilla negra Uno cuesta S/ 179.50.",
    "Tenemos 2 unidades de Zapatilla negra Uno en stock.",
  ];
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    completion(replies.shift() ?? "Zapatilla negra Uno cuesta S/ 150.00."),
  );
  const report = await evaluateLive("fixture-key", "gpt-4o-mini", {
    profile: "core",
    version: 2,
  });
  assert.equal(report.pass, true);
  assert.equal(report.cases.length, 3);
  const cohort = {
    version: 2,
    tenantIds: ["tenant-a"],
    reviewer: "test",
    reviewRef: "test/2",
    report,
    reportDigest: liveReportDigest(report),
  };
  const config = {
    get: (key, fallback) =>
      key === "OPENAI_API_KEY" ? "fixture-key" : fallback,
  };
  const router = new AiModelRouter(config, [new OpenAiChatProvider(config)]);
  const { runtime } = createSalesFixture({}, config, router);
  const turn = (tenantId) =>
    runtime.generateReply({
      tenantId,
      inboundText: "Precio de Zapatilla negra Uno",
      salesState: initialSalesState(),
    });
  assert.equal((await turn("tenant-a")).trace.prompt.version, 1);
  core.cohort = cohort;
  assert.equal((await turn("tenant-a")).trace.prompt.version, 2);
  assert.equal((await turn("tenant-b")).trace.prompt.version, 1);
  const instructions = (index) =>
    JSON.parse(fetch.mock.calls[index].arguments[1].body).messages[0].content;
  assert.match(instructions(4), /Candidate instructions/);
  assert.doesNotMatch(instructions(5), /Candidate instructions/);

  for (const change of [
    (copy) => {
      copy.mode = "simulated-provider";
    },
    (copy) => {
      copy.datasetVersion++;
    },
    (copy) => {
      copy.cases.pop();
    },
    (copy) => {
      copy.cases[0].prompt.version = 1;
    },
    (copy) => {
      copy.cases[0].outcome = "fallback";
    },
    (copy) => {
      copy.cases[0].metrics.price_accuracy = 0;
    },
    (copy) => {
      copy.summaries[0].metrics.price_accuracy.samples = 1;
    },
    (copy) => {
      copy.cases[0].model = "different-model";
    },
  ]) {
    const copy = structuredClone(report);
    change(copy);
    core.cohort = {
      ...cohort,
      report: copy,
      reportDigest: liveReportDigest(copy),
    };
    assert.equal(resolveSalesPromptCohort("core"), null);
  }
  core.cohort = { ...cohort, reportDigest: "invalid" };
  assert.equal((await turn("tenant-a")).trace.prompt.version, 1);
  core.cohort = { ...cohort, reviewer: "" };
  assert.equal(resolveSalesPromptCohort("core"), null);
  core.cohort = cohort;
  fetch.mock.mockImplementationOnce(async () =>
    Response.json({
      model: "other-snapshot",
      choices: [
        {
          message: {
            content: JSON.stringify({
              replyText: "Zapatilla negra Uno cuesta S/ 150.00.",
              productNames: ["Zapatilla negra Uno"],
              usedCatalog: true,
              escalate: false,
            }),
          },
        },
      ],
    }),
  );
  assert.equal((await turn("tenant-a")).trace.validation, "fallback");
  delete core.cohort;
  assert.equal((await turn("tenant-a")).trace.prompt.version, 1);
});
