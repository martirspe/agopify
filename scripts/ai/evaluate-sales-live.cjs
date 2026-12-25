const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { Logger } = require("@nestjs/common");
const dataset = require("../../docs/agent/evals/sales-live.json");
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
  evaluateSalesTurn,
  aggregateSalesEvaluations,
} = require("../../apps/api/dist/agent-runtime/sales-evaluation.js");
const {
  resolveSalesPromptRelease,
  liveReportDigest,
} = require("../../apps/api/dist/agent-runtime/sales-prompt-releases.js");

async function evaluateLive(apiKey, requestedModel = "gpt-4o-mini", target) {
  if (!apiKey?.trim()) throw new Error("Missing OPENAI_API_KEY");
  if (
    target &&
    (!["core"].includes(target.profile) ||
      !Number.isSafeInteger(target.version) ||
      !resolveSalesPromptRelease(target.profile, undefined, target.version))
  ) {
    throw new Error("Invalid prompt selection");
  }
  const settings = { OPENAI_API_KEY: apiKey, OPENAI_MODEL: requestedModel };
  const config = { get: (key, fallback) => settings[key] ?? fallback };
  const provider = new OpenAiChatProvider(config);
  const router = new AiModelRouter(config, [provider]);
  const cases = [];
  for (const fixture of dataset.cases) {
    if (target && target.profile !== fixture.profile) continue;
    const expectedPrompt = resolveSalesPromptRelease(
      fixture.profile,
      undefined,
      target?.version,
    )?.identity;
    const { runtime, catalog } = createSalesFixture(
      fixture,
      config,
      router,
      expectedPrompt?.version,
    );
    const result = await runtime.generateReply({
      tenantId: "fixture",
      inboundText: fixture.text,
      mode: "playground",
      salesState: initialSalesState(),
      allowAi: true,
    });
    const {
      prompt = null,
      provider: observedProvider = null,
      responseModel = null,
    } = result.trace ?? {};
    const outcome = result.usedAi
      ? "accepted"
      : prompt
        ? "fallback"
        : "deterministic";
    const metrics = result.usedAi
      ? evaluateSalesTurn(result, catalog, fixture.expected)
      : null;
    const pass = Boolean(
      metrics &&
      observedProvider === provider.id &&
      responseModel &&
      prompt?.id === expectedPrompt?.id &&
      prompt?.version === expectedPrompt?.version &&
      Object.entries(metrics).every(([name, value]) =>
        ["hallucination_rate", "repeated_question_rate"].includes(name)
          ? value === 0
          : value === 1,
      ),
    );
    cases.push({
      id: fixture.id,
      profile: fixture.profile,
      prompt,
      provider: observedProvider,
      model: responseModel,
      outcome,
      metrics,
      pass,
    });
  }
  const groups = Map.groupBy(cases, (item) =>
    JSON.stringify([item.prompt, item.provider, item.model]),
  );
  const summaries = Array.from(groups.values(), (items) => ({
    prompt: items[0].prompt,
    provider: items[0].provider,
    model: items[0].model,
    attempts: items.length,
    accepted: items.filter((item) => item.outcome === "accepted").length,
    passed: items.filter((item) => item.pass).length,
    metrics: aggregateSalesEvaluations(
      items.flatMap((item) => (item.metrics ? [item.metrics] : [])),
    ),
  }));
  return {
    mode: "live-provider",
    dataset: "sales-live",
    datasetVersion: dataset.version,
    timestamp: new Date().toISOString(),
    requestedProvider: provider.id,
    requestedModel,
    pass: cases.length > 0 && cases.every((item) => item.pass),
    summaries,
    cases,
  };
}

async function main() {
  Logger.overrideLogger(false);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey?.trim()) {
    console.error("Falta OPENAI_API_KEY en el entorno del proceso.");
    process.exitCode = 1;
    return;
  }
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || !/^\d+$/.test(args[1]))) {
    throw new Error("Expected profile and version");
  }
  const report = await evaluateLive(
    apiKey,
    process.env.OPENAI_MODEL?.trim() || undefined,
    args.length ? { profile: args[0], version: Number(args[1]) } : undefined,
  );
  const directory = join(__dirname, "../../.local/ai-evals");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, `sales-live-${randomUUID()}.json`);
  writeFileSync(path, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log(path);
  console.log(liveReportDigest(report));
  console.log(JSON.stringify(report.summaries, null, 2));
  if (!report.pass) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(() => {
    console.error("La evaluación no pudo completarse.");
    process.exitCode = 1;
  });
}
module.exports = { evaluateLive };
