const { join } = require("node:path");
const root = join(__dirname, "../..");
const { SalesAgentRuntimeService } = require(
  join(root, "apps/api/dist/agent-runtime/sales-agent-runtime.service.js"),
);
const { SalesAgentToolsService } = require(
  join(root, "apps/api/dist/agent-runtime/sales-agent-tools.service.js"),
);

const product = (id, name, cents) => ({
  id,
  handle: id,
  name,
  descriptionShort: "Para uso diario",
  basePriceCents: cents,
  currency: "PEN",
  categories: ["Zapatillas"],
  isAvailable: true,
  stockUnlimited: false,
  stockQty: 2,
  stockLabel: "2 en stock",
  priceLabel: `S/ ${(cents / 100).toFixed(2)}`,
  isService: false,
  productUrl: null,
  imageUrl: null,
  variants: [
    {
      id: `${id}-40`,
      label: "Negro / 40",
      isAvailable: true,
      priceCents: cents,
      priceLabel: `S/ ${(cents / 100).toFixed(2)}`,
      stockLabel: "2 en stock",
    },
  ],
});

function createSalesFixture(fixture, config, router, version) {
  // Only the isolated evaluator selects a release directly.
  class EvaluationRuntime extends SalesAgentRuntimeService {
    selectPrompt = (profile) => {
      const {
        resolveSalesPromptRelease,
      } = require("../../apps/api/dist/agent-runtime/sales-prompt-releases.js");
      return resolveSalesPromptRelease(profile, undefined, version);
    };
  }
  let catalog = [
    product("one", "Zapatilla negra Uno", fixture.priceCents ?? 15000),
    product("two", "Zapatilla negra Dos", 16000),
  ];
  if (fixture.exhausted)
    catalog[0] = {
      ...catalog[0],
      stockQty: 0,
      stockLabel: "Agotado",
      isAvailable: false,
      variants: [],
    };
  if (fixture.deactivated) catalog = catalog.filter((p) => p.id !== "one");
  const tools = new SalesAgentToolsService(null, null, config);
  tools.listAvailableProducts = async (tenantId) =>
    tenantId === "fixture" ? catalog : [];
  tools.getProducts = async (tenantId, ids) =>
    tenantId === "fixture" ? catalog.filter((p) => ids.includes(p.id)) : [];
  tools.catalogOverview = async () => ({
    total: catalog.length,
    categories: [],
    storeUrl: null,
  });
  tools.browseProducts = async () => ({ products: catalog, remaining: 0 });
  tools.shippingRules = async () =>
    fixture.deliveryEnabled
      ? {
          deliveryEnabled: true,
          freeShippingFromCents: null,
          pickupEnabled: false,
          pickupAddress: null,
          shippingOriginUbigeo: "150122",
          carrierRates: { olva: [900, 1200, 1600, 2200, 2800] },
        }
      : fixture.pickupEnabled
        ? {
            deliveryEnabled: false,
            freeShippingFromCents: null,
            pickupEnabled: true,
            pickupAddress: "Local central",
            shippingOriginUbigeo: null,
            carrierRates: null,
          }
        : null;
  tools.listActivePublishedDiscounts = async () => ({
    discounts: [],
    trace: {
      name: "list_promotions",
      status: "skipped",
      summary: "Sin descuentos publicados y activos",
      data: { count: 0, ids: [] },
    },
  });
  const Runtime =
    version === undefined ? SalesAgentRuntimeService : EvaluationRuntime;
  const runtime = new Runtime(
    { salesAgent: { findFirst: async () => null } },
    config,
    tools,
    { getRuntimeKnowledge: async () => ({ faqs: [], journeys: [] }) },
    undefined,
    router,
  );
  return { runtime, catalog };
}

module.exports = { createSalesFixture };
