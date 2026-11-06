import { test } from "node:test";
import assert from "node:assert/strict";
import {
  experimentHash,
  checkExperiment,
  buildExperimentInput,
  scoreExperimentAnswer,
  runEquipmentComparison,
  type EquipmentExperiment,
} from "../app/services/products/equipment-experiment.server";
const make = (): EquipmentExperiment => ({
  version: "equipment-reviewed-v1",
  products: [
    {
      sku: "UNIT-A",
      title: "Test cooler",
      sourceText: "Operating voltage: 115V.",
      variants: [],
      facts: [
        {
          field: "specs.voltage",
          value: 115,
          quote: "115V",
          sourceUrl: "https://example.com/manufacturer/spec.pdf",
        },
      ],
    },
  ],
  questions: [
    {
      id: "CASE-A",
      query: "115V cooler",
      expectedSkus: ["UNIT-A"],
      allowNoMatches: false,
    },
  ],
  review: {
    status: "pending",
    reviewer: null,
    reviewedAt: null,
    contentHash: null,
    openDecisions: ["Confirm model identity"],
  },
});
const approve = (x: EquipmentExperiment) => {
  x.review = {
    status: "approved",
    reviewer: "Independent fixture reviewer",
    reviewedAt: "2026-11-06T17:00:00Z",
    contentHash: experimentHash(x),
    openDecisions: [],
  };
  return x;
};
test("pending source decisions block all model calls", async () => {
  let called = 0;
  const result = await runEquipmentComparison(make(), async () => {
    called++;
    throw new Error("Should not be called");
  });
  assert.equal(called, 0);
  assert.equal(result.status, "blocked");
  assert.equal(result.baselineAccuracy, null);
});
test("approval is bound to exact sources and questions", () => {
  const fixture = approve(make());
  assert.equal(checkExperiment(fixture).length, 0);
  fixture.questions[0].query = "120V cooler";
  assert.ok(checkExperiment(fixture).some((x) => x.includes("hash")));
});
test("missing evidence, duplicate IDs and unexpected expected products cannot pass review gate", () => {
  const x = make();
  x.products[0].facts[0].quote = "208V";
  x.questions.push({ ...x.questions[0] });
  x.questions[0].expectedSkus = ["NOT-PRESENT"];
  approve(x);
  const errors = checkExperiment(x);
  assert.ok(errors.some((x) => x.includes("quote")));
  assert.ok(errors.some((x) => x.includes("Duplicate question")));
  assert.ok(errors.some((x) => x.includes("absent")));
});
test("before and after share every raw fact, with only reviewed structure added", () => {
  const x = approve(make());
  const baseline = buildExperimentInput(x, "baseline"),
    enriched = buildExperimentInput(x, "enriched");
  assert.equal(baseline[0].descriptionHtml, enriched[0].descriptionHtml);
  assert.equal(baseline[0].title, enriched[0].title);
  assert.deepEqual(baseline[0].variants, enriched[0].variants);
  assert.deepEqual(baseline[0].metafields, {});
  assert.deepEqual(enriched[0].metafields, { "specs.voltage": "115" });
});
test("answer keys and predicted failures never enter model input", () => {
  const x = approve(make());
  const input = JSON.stringify(buildExperimentInput(x, "enriched"));
  assert.doesNotMatch(
    input,
    /expectedSkus|allowNoMatches|CASE-A|baseline_failure/,
  );
});
test("abstentions are not counted as correct negative results", () => {
  const q = {
    id: "q",
    query: "No match",
    expectedSkus: [],
    allowNoMatches: true,
  };
  assert.equal(
    scoreExperimentAnswer(q, {
      status: "insufficient_evidence",
      matches: [],
      explanation: "Unknown",
    }).correct,
    false,
  );
  assert.equal(
    scoreExperimentAnswer(q, {
      status: "no_matches",
      matches: [],
      explanation: "No matching products",
    }).correct,
    true,
  );
});
test("extra or duplicate matches and contradictory statuses fail", () => {
  const q = make().questions[0];
  const match = { handle: "unit-a", variantOptions: {}, evidence: [] };
  assert.equal(
    scoreExperimentAnswer(q, {
      status: "matched",
      matches: [match],
      explanation: "Found",
    }).correct,
    true,
  );
  assert.equal(
    scoreExperimentAnswer(q, {
      status: "matched",
      matches: [match, match],
      explanation: "Found",
    }).correct,
    false,
  );
  assert.equal(
    scoreExperimentAnswer(q, {
      status: "insufficient_evidence",
      matches: [match],
      explanation: "Unknown",
    }).correct,
    false,
  );
});
test("approved comparison uses identical question text and reports actual before/after scores", async () => {
  const x = approve(make());
  const calls: string[] = [];
  const result = await runEquipmentComparison(x, async (query, products) => {
    calls.push(query);
    return {
      answer: {
        status: "matched",
        matches: products[0].metafields["specs.voltage"]
          ? [{ handle: "unit-a", variantOptions: {}, evidence: [] }]
          : [],
        explanation: "Synthetic harness test",
      },
      raw: { synthetic: true },
      elapsedMs: 1,
    };
  });
  assert.equal(result.status, "complete");
  assert.deepEqual(calls, ["115V cooler", "115V cooler"]);
  assert.equal(result.baselineAccuracy, 0);
  assert.equal(result.enrichedAccuracy, 1);
  assert.equal(result.upliftPercentagePoints, 100);
});
test("incomplete responses or errors do not become full-run accuracy", async () => {
  let calls = 0;
  const result = await runEquipmentComparison(approve(make()), async () => {
    calls++;
    throw new Error("Unavailable");
  });
  assert.equal(result.status, "incomplete");
  assert.equal(result.baselineAccuracy, null);
  assert.equal(result.enrichedAccuracy, null);
  assert.equal(calls, 1);
});
