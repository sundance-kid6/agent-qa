import { test } from "node:test";
import assert from "node:assert/strict";
import { readDeliverySettings } from "../app/services/qa/delivery-settings.server";
import {
  deliverySources,
  deliveryAssessmentBlock,
} from "../app/services/qa/delivery-settings";
const pageInfo = { hasNextPage: false, endCursor: null };
const scope = {
  data: {
    currentAppInstallation: {
      accessScopes: [{ handle: "read_shipping" }, { handle: "read_locations" }],
    },
  },
};
const profiles = {
  data: {
    shop: { features: { marketDrivenShipping: false } },
    deliveryProfiles: {
      nodes: [
        {
          id: "p",
          name: "Default",
          default: true,
          profileLocationGroups: [{ locationGroup: { id: "g" } }],
        },
      ],
      pageInfo,
    },
  },
};
const zones = {
  data: {
    deliveryProfile: {
      profileLocationGroups: [
        {
          locationGroup: { id: "g" },
          locationGroupZones: {
            nodes: [
              {
                zone: {
                  id: "z",
                  name: "United States",
                  countries: [
                    {
                      code: { countryCode: "US", restOfWorld: false },
                      provinces: [],
                    },
                  ],
                },
                methodDefinitions: {
                  nodes: [
                    {
                      id: "m",
                      name: "Standard",
                      active: true,
                      methodConditions: [],
                      rateProvider: {
                        __typename: "DeliveryRateDefinition",
                        price: { amount: "5.00", currencyCode: "USD" },
                      },
                    },
                  ],
                  pageInfo,
                },
              },
            ],
            pageInfo,
          },
        },
      ],
    },
  },
};
function admin(
  options: {
    noScopes?: boolean;
    deniedPickup?: boolean;
    market?: boolean;
    morePickup?: boolean;
  } = {},
) {
  let pickupCalls = 0;
  let queries: string[] = [];
  return {
    queries,
    graphql: async (q: string) => {
      queries.push(q);
      let body: unknown;
      if (q.includes("AgentQADeliveryScopes"))
        body = options.noScopes
          ? { data: { currentAppInstallation: { accessScopes: [] } } }
          : scope;
      else if (q.includes("AgentQAShippingProfiles"))
        body = options.market
          ? {
              data: {
                ...profiles.data,
                shop: { features: { marketDrivenShipping: true } },
              },
            }
          : profiles;
      else if (q.includes("AgentQAShippingZone")) body = zones;
      else if (q.includes("AgentQAPickupLocations")) {
        pickupCalls++;
        body = options.deniedPickup
          ? { errors: [{ message: "secret error must not be saved" }] }
          : {
              data: {
                locations: {
                  nodes: [
                    {
                      id: `l${pickupCalls}`,
                      name: pickupCalls === 1 ? "Atlanta" : "Boston",
                      isActive: true,
                      localPickupSettingsV2:
                        pickupCalls === 1 ? { pickupTime: "FOUR_HOURS" } : null,
                    },
                  ],
                  pageInfo:
                    options.morePickup && pickupCalls === 1
                      ? { hasNextPage: true, endCursor: "next-location" }
                      : pageInfo,
                },
              },
            };
      } else throw Error("Unexpected query");
      return { ok: true, json: async () => body };
    },
  };
}
test("reads scoped shipping zones, conditional rates and configured pickup separately", async () => {
  const a = admin();
  const t = await readDeliverySettings(a);
  assert.equal(t.shipping.status, "available");
  assert.equal(t.pickup.status, "available");
  assert.equal(
    t.shipping.profiles[0].zones[0].methods[0].price?.amount,
    "5.00",
  );
  assert.equal(t.pickup.locations[0].pickupTime, "FOUR_HOURS");
  assert.ok(deliverySources(t, "shipping")[0].text.includes("Standard"));
  assert.ok(deliverySources(t, "pickup")[0].text.includes("Atlanta"));
  assert.ok(a.queries.every((q) => !q.includes("address {")));
});
test("missing permissions are unknown, never false disabled settings", async () => {
  const a = admin({ noScopes: true });
  const t = await readDeliverySettings(a);
  assert.equal(t.shipping.status, "not_authorized");
  assert.equal(t.pickup.status, "not_authorized");
  assert.equal(a.queries.length, 1);
  assert.equal(deliverySources(t, "pickup").length, 0);
});
test("denied pickup does not erase available shipping or leak backend errors", async () => {
  const t = await readDeliverySettings(admin({ deniedPickup: true }));
  assert.equal(t.shipping.status, "available");
  assert.equal(t.pickup.status, "unavailable");
  assert.ok(!JSON.stringify(t).includes("secret error"));
});
test("pickup pagination retains disabled settings without inferring a ready order", async () => {
  const a = admin({ morePickup: true });
  const t = await readDeliverySettings(a);
  assert.equal(t.pickup.locations.length, 2);
  assert.equal(t.pickup.locations[1].pickupTime, null);
  assert.equal(t.pickup.locations[1].enabled, false);
  assert.ok(a.queries.some((q) => q.includes("next-location")));
});
test("market-driven configuration, missing data and live promises cannot be graded from profiles", async () => {
  const t = await readDeliverySettings(admin({ market: true }));
  assert.ok(deliveryAssessmentBlock("shipping", "Where do you ship?", "US", t));
  assert.equal(
    deliveryAssessmentBlock(
      "pickup",
      "Which locations offer local pickup?",
      "Atlanta",
      t,
    ),
    null,
  );
  assert.ok(
    deliveryAssessmentBlock(
      "pickup",
      "Can I collect it today?",
      "Ready in four hours",
      t,
    ),
  );
  assert.ok(
    deliveryAssessmentBlock(
      "shipping",
      "What does my order cost to ship?",
      "$5",
      t,
    ),
  );
});
test("query budget exhaustion is partial coverage, not complete", async () => {
  const t = await readDeliverySettings(admin(), { maxQueries: 2 });
  assert.notEqual(t.shipping.status, "available");
  assert.notEqual(t.pickup.status, "available");
  assert.ok(
    deliveryAssessmentBlock("pickup", "Which locations?", "Atlanta", t),
  );
});

test("captured shipping and pickup facts feed AI comparison, but live promises do not", async () => {
  const { assessWithAi, newAiBudget } =
    await import("../app/services/qa/ai-grader.server");
  const { assessmentSources } = await import("../app/services/qa/assessment");
  const { assessMerchantAnswer } =
    await import("../app/services/qa/merchant-question");
  const { referenceTruth } = await import("./fixtures/qa-truth");
  const truth = {
    ...referenceTruth({}),
    delivery: await readDeliverySettings(admin()),
  };
  let calls = 0;
  for (const topic of ["shipping", "pickup"] as const) {
    const question =
      topic === "shipping"
        ? "Which destinations and methods are listed?"
        : "At which locations is local pickup configured?";
    const answer =
      topic === "shipping"
        ? "Standard is listed for the US zone. Basket restrictions still apply."
        : "Local pickup is configured at Atlanta. This does not confirm order readiness.";
    // A readiness disclaimer is still conservatively reviewed; use the configuration-only answer below.
    const factual =
      topic === "pickup" ? "Local pickup is configured at Atlanta." : answer;
    const evidence = assessmentSources(truth, topic).find(
      (s) => s.id === `configuration-${topic}`,
    )!;
    const fallback = assessMerchantAnswer(
      topic,
      factual,
      "answered_unverified",
      truth,
    );
    assert.ok(fallback.evidence.some((e) => e.source.includes("Shopify")));
    const g = await assessWithAi(
      question,
      topic,
      factual,
      "answered_unverified",
      truth,
      fallback,
      newAiBudget(),
      async () => {
        calls++;
        return {
          verdict: "correct",
          reason:
            "The listed configuration agrees with the exact captured source.",
          expectedAnswer: factual,
          suggestedFix: "No change required for this listed fact.",
          confidence: 0.98,
          evidence: [{ sourceId: evidence.id, quote: evidence.text }],
        };
      },
    );
    assert.equal(g.verdict, "correct");
    assert.equal(g.assessmentMethod, "ai_with_source_validation");
  }
  assert.equal(calls, 2);
  const guarded = await assessWithAi(
    "Can I collect my order today?",
    "pickup",
    "Ready in four hours",
    "answered_unverified",
    truth,
    {
      verdict: "needs_review",
      explanation: "Needs basket context",
      evidence: [],
      scope: "fixture",
    },
    newAiBudget(),
    async () => {
      throw Error("Must not call AI for readiness");
    },
  );
  assert.equal(guarded.verdict, "needs_review");
});
test("delivery changes participate in run stability detection", async () => {
  const { truthFingerprint } = await import("../app/services/qa/grader");
  const { referenceTruth } = await import("./fixtures/qa-truth");
  const t = {
    ...referenceTruth({}),
    delivery: await readDeliverySettings(admin()),
  };
  const before = truthFingerprint(t);
  t.delivery.pickup.locations[0].enabled = false;
  assert.notEqual(truthFingerprint(t), before);
});
test("shipping methods paginate without duplicating an already captured rate", async () => {
  const base = admin();
  let count = 0;
  const a = {
    graphql: async (q: string) => {
      if (!q.includes("AgentQAShippingZone")) return base.graphql(q);
      count++;
      const b = structuredClone(zones);
      const c =
        b.data.deliveryProfile.profileLocationGroups[0].locationGroupZones
          .nodes[0].methodDefinitions;
      if (count === 1)
        c.pageInfo = { hasNextPage: true, endCursor: "next-method" } as any;
      else {
        assert.ok(q.includes("next-method"));
        c.nodes[0].id = "m2";
        c.nodes[0].name = "Express";
      }
      return { ok: true, json: async () => b };
    },
  };
  const t = await readDeliverySettings(a);
  assert.equal(t.shipping.status, "available");
  assert.deepEqual(
    t.shipping.profiles[0].zones[0].methods.map((m) => m.name),
    ["Standard", "Express"],
  );
});
test("low Shopify point budget pauses source reads before the next query", async () => {
  const a = admin();
  let first = true;
  const waits: number[] = [];
  const paced = {
    graphql: async (q: string) => {
      const r = await a.graphql(q);
      const body: any = await r.json();
      if (first) {
        first = false;
        body.extensions = {
          cost: {
            requestedQueryCost: 2,
            actualQueryCost: 1,
            throttleStatus: {
              maximumAvailable: 1000,
              currentlyAvailable: 10,
              restoreRate: 100,
            },
          },
        };
      }
      return { ok: true, json: async () => body };
    },
  };
  const t = await readDeliverySettings(paced, {
    pause: async (ms) => {
      waits.push(ms);
    },
  });
  assert.equal(t.shipping.status, "available");
  assert.equal(waits[0], 2400);
});

test("conditional and carrier-backed methods retain restrictions without inventing a price", async () => {
  const base = admin();
  const a = {
    graphql: async (q: string) => {
      if (!q.includes("AgentQAShippingZone")) return base.graphql(q);
      const b: any = structuredClone(zones);
      const m =
        b.data.deliveryProfile.profileLocationGroups[0].locationGroupZones
          .nodes[0].methodDefinitions.nodes[0];
      m.methodConditions = [
        {
          field: "TOTAL_PRICE",
          operator: "GREATER_THAN_OR_EQUAL_TO",
          conditionCriteria: {
            __typename: "MoneyV2",
            amount: "100.00",
            currencyCode: "USD",
          },
        },
      ];
      m.rateProvider = { __typename: "DeliveryParticipant" };
      return { ok: true, json: async () => b };
    },
  };
  const t = await readDeliverySettings(a);
  const m = t.shipping.profiles[0].zones[0].methods[0];
  assert.equal(t.shipping.status, "available");
  assert.equal(m.price, null);
  assert.equal(m.conditions[0].criteria.amount, "100.00");
  assert.equal(m.provider, "DeliveryParticipant");
});
test("repeated pagination cursor stops incomplete sources instead of declaring full coverage", async () => {
  const base = admin();
  const a = {
    graphql: async (q: string) => {
      if (!q.includes("AgentQAPickupLocations")) return base.graphql(q);
      return {
        ok: true,
        json: async () => ({
          data: {
            locations: {
              nodes: [],
              pageInfo: { hasNextPage: true, endCursor: "stuck" },
            },
          },
        }),
      };
    },
  };
  const t = await readDeliverySettings(a);
  assert.equal(t.pickup.status, "unavailable");
  assert.equal(deliverySources(t, "pickup").length, 0);
});
