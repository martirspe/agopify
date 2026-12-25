// Run only against the disposable agopify_test database, with OpenAI configured.
const assert = require("node:assert/strict");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { NestFactory } = require("@nestjs/core");
const { FastifyAdapter } = require("@nestjs/platform-fastify");
const { ValidationPipe } = require("@nestjs/common");
const { AppModule } = require("../../apps/api/dist/app.module.js");
const { AuthService } = require("../../apps/api/dist/auth/auth.service.js");
const {
  PrismaService,
} = require("../../apps/api/dist/prisma/prisma.service.js");
const {
  ShippingService,
} = require("../../apps/api/dist/shipping/shipping.service.js");
const {
  SalesAgentRuntimeService,
} = require("../../apps/api/dist/agent-runtime/sales-agent-runtime.service.js");
const {
  resolveSalesPromptRelease,
  resolveSalesPromptCohort,
} = require("../../apps/api/dist/agent-runtime/sales-prompt-releases.js");

async function main() {
  const database = new URL(process.env.DATABASE_URL);
  assert.equal(database.hostname, "test-postgres");
  assert.equal(database.pathname, "/agopify_test");
  assert.equal(process.env.APP_ENV, "test");
  assert.ok(process.env.OPENAI_API_KEY?.trim());
  assert.equal(process.env.OPENAI_MODEL, "gpt-4.1-mini");
  const app = await NestFactory.create(AppModule, new FastifyAdapter(), {
    logger: false,
  });
  try {
    app.setGlobalPrefix("api/v1");
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    const prisma = app.get(PrismaService);
    const runtime = app.get(SalesAgentRuntimeService);
    const baseline = resolveSalesPromptRelease("core");
    const candidate = resolveSalesPromptCohort("core", undefined, true);
    assert.equal(baseline?.identity.version, 1);
    assert.equal(candidate?.identity.version, 2);
    assert.equal(
      candidate.evaluatedModel.requestedModel,
      process.env.OPENAI_MODEL,
    );
    let observed;
    const generate = runtime.generateReply.bind(runtime);
    runtime.generateReply = async (params) => {
      const result = await generate(params);
      observed = {
        prompt: result.trace?.prompt ?? null,
        model: result.trace?.responseModel ?? null,
        validation: result.trace?.validation ?? null,
        usedAi: result.usedAi === true,
      };
      return result;
    };
    const results = [];
    for (const release of [baseline, candidate]) {
      runtime.selectPrompt = () => release;
      const session = await app.get(AuthService).register(
        {
          email: "checkout-" + randomUUID() + "@example.test",
          password: "synthetic-test-password",
          fullName: "Checkout fixture",
          businessName: "Checkout fixture",
          acceptTerms: true,
        },
        { emailCode: true },
      );
      const product = await prisma.product.create({
        data: {
          tenantId: session.tenantId,
          name: "Taza de cerámica",
          handle: "taza-de-ceramica",
          basePriceCents: 2990,
          categories: ["Taza"],
          status: "ACTIVE",
          stockUnlimited: false,
          stockQty: 10,
          channelListings: {
            create: { channel: "WHATSAPP", isPublished: true },
          },
        },
      });
      await app.get(ShippingService).update(session.tenantId, {
        deliveryEnabled: true,
        shippingOriginUbigeo: "150122",
        carrierRates: { shalom: [800, 1300, 1500, 2000, 2600] },
      });
      const headers = {
        authorization: "Bearer " + session.accessToken,
        "content-type": "application/json",
      };
      const current = await fetch(base + "/api/v1/agents/playground/session", {
        headers,
      });
      assert.equal(current.status, 200);
      const url =
        base +
        "/api/v1/agents/playground/sessions/" +
        (await current.json()).id +
        "/messages";
      const steps = [
        {
          id: "price",
          text: "Precio de Taza de cerámica",
          includes: "S/ 29.90",
          checkout: false,
        },
        {
          id: "select",
          text: "Quiero comprar la Taza de cerámica",
          includes: "cuántas unidades",
          checkout: false,
        },
        {
          id: "quantity",
          text: "3 unidades",
          includes: "distrito",
          checkout: false,
        },
        { id: "delivery", text: "SJL", includes: "S/ 97.70", checkout: true },
      ];
      const turns = [];
      for (const step of steps) {
        observed = undefined;
        const started = performance.now();
        const response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ text: step.text }),
        });
        assert.equal(response.status, 201);
        const reply = (await response.json()).lastAgentReply;
        const order = reply.tools.find(
          (tool) => tool.name === "create_order" && tool.status === "ok",
        );
        const payment = reply.tools.find(
          (tool) => tool.name === "create_payment_link" && tool.status === "ok",
        );
        const proof = {
          id: step.id,
          latencyMs: Math.round(performance.now() - started),
          ...observed,
          priceOrQuestion:
            step.includes === null ||
            reply.replyText.toLowerCase().includes(step.includes.toLowerCase()),
          checkout: Boolean(reply.checkoutUrl),
          orderTotalCents: order?.data?.totalCents ?? null,
          dryRun: reply.dryRun === true,
          simulatedLink:
            typeof reply.checkoutUrl === "string" &&
            reply.checkoutUrl.startsWith("https://playground.local/checkout/"),
          simulatedOrder: order?.data?.dryRun === true,
          simulatedPayment: payment?.data?.dryRun === true,
          handoff: reply.escalate === true,
        };
        proof.pass =
          proof.dryRun &&
          proof.priceOrQuestion &&
          !proof.handoff &&
          proof.checkout === step.checkout &&
          (step.checkout
            ? proof.orderTotalCents === 9770 &&
              proof.simulatedOrder &&
              proof.simulatedPayment &&
              proof.simulatedLink
            : !order && !payment);
        turns.push(proof);
      }
      const orders = await prisma.order.count({
        where: { tenantId: session.tenantId },
      });
      const payments = await prisma.payment.count({
        where: { order: { tenantId: session.tenantId } },
      });
      const stock = await prisma.product.findUnique({
        where: { id: product.id },
        select: { stockQty: true },
      });
      const modelVerified = turns.some(
        (turn) =>
          turn.usedAi &&
          turn.prompt?.version === release.identity.version &&
          turn.model === "gpt-4.1-mini-2025-04-14" &&
          turn.validation === "passed",
      );
      results.push({
        version: release.identity.version,
        turns,
        orders,
        payments,
        stock: stock.stockQty,
        pass:
          turns.every((turn) => turn.pass) &&
          orders === 0 &&
          payments === 0 &&
          stock.stockQty === 10 &&
          modelVerified,
      });
    }
    const directory = join(__dirname, "../../.local/ai-evals");
    mkdirSync(directory, { recursive: true });
    const report = {
      timestamp: new Date().toISOString(),
      model: process.env.OPENAI_MODEL,
      mode: "isolated-http-playground",
      results,
    };
    const path = join(directory, "sales-checkout-" + randomUUID() + ".json");
    writeFileSync(path, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(path);
    console.log(JSON.stringify(results));
    if (results.some((result) => !result.pass)) process.exitCode = 1;
  } finally {
    await app.close();
  }
}
main().catch((error) => {
  console.error(error.name, error.code ?? "");
  process.exitCode = 1;
});
