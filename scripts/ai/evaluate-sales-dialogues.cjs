const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { Logger } = require("@nestjs/common");
const dataset = require("../../docs/agent/evals/sales-dialogues.json");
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
} = require("../../apps/api/dist/agent-runtime/sales-prompt-releases.js");

async function evaluateDialogues(apiKey, model = "gpt-4o-mini") {
  if (!apiKey?.trim()) throw new Error("Missing OPENAI_API_KEY");
  const config = {
    get: (key, fallback) =>
      ({ OPENAI_API_KEY: apiKey, OPENAI_MODEL: model })[key] ?? fallback,
  };
  const router = new AiModelRouter(config, [new OpenAiChatProvider(config)]);
  const versions = [];
  for (const version of [1, 2]) {
    const release = resolveSalesPromptRelease("core", undefined, version);
    if (!release) throw new Error("Missing prompt release");
    const turns = [];
    for (let repetition = 1; repetition <= 2; repetition++) {
      for (const scenario of dataset.cases) {
        const { runtime, catalog } = createSalesFixture(
          {},
          config,
          router,
          version,
        );
        let state = initialSalesState();
        const history = [];
        for (const [index, turn] of scenario.turns.entries()) {
          const result = await runtime.generateReply({
            tenantId: "fixture",
            inboundText: turn.text,
            mode: "playground",
            messageId: String(index),
            history,
            salesState: state,
            allowAi: true,
          });
          state = result.salesState;
          history.push(
            { role: "buyer", text: turn.text },
            {
              role: "agent",
              text: result.replyText,
              productIds: state?.recommendedProductIds,
            },
          );
          const metrics = evaluateSalesTurn(result, catalog, turn.expected);
          const outcome = result.usedAi
            ? "accepted"
            : result.trace?.prompt
              ? "fallback"
              : "deterministic";
          const pass = Object.entries(metrics).every(([name, score]) =>
            ["repeated_question_rate", "hallucination_rate"].includes(name)
              ? score === 0
              : score === 1,
          );
          turns.push({
            scenario: scenario.id,
            repetition,
            turn: index + 1,
            prompt: result.trace?.prompt ?? null,
            provider: result.trace?.provider ?? null,
            model: result.trace?.responseModel ?? null,
            outcome,
            metrics,
            pass,
          });
        }
      }
    }
    const accepted = turns.filter((turn) => turn.outcome === "accepted");
    versions.push({
      version,
      turns,
      passed: turns.filter((turn) => turn.pass).length,
      accepted: accepted.length,
      fallback: turns.filter((turn) => turn.outcome === "fallback").length,
      metrics: aggregateSalesEvaluations(turns.map((turn) => turn.metrics)),
      modelMetrics: aggregateSalesEvaluations(
        accepted.map((turn) => turn.metrics),
      ),
    });
  }
  return {
    mode: "live-dialogues",
    datasetVersion: dataset.version,
    requestedModel: model,
    timestamp: new Date().toISOString(),
    versions,
  };
}

async function main() {
  Logger.overrideLogger(false);
  const report = await evaluateDialogues(
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_MODEL || undefined,
  );
  const dir = join(__dirname, "../../.local/ai-evals");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `sales-dialogues-${randomUUID()}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log(file);
  for (const version of report.versions)
    console.log(
      JSON.stringify({
        version: version.version,
        total: version.turns.length,
        passed: version.passed,
        accepted: version.accepted,
        fallback: version.fallback,
      }),
    );
  if (
    report.versions.some((version) => version.passed !== version.turns.length)
  )
    process.exitCode = 1;
}

if (require.main === module)
  main().catch((error) => {
    console.error(error.name);
    process.exitCode = 1;
  });
module.exports = { evaluateDialogues };
