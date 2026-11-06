import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatCoreSuggestion,
  formatMetafieldSuggestion,
} from "../engine/data/schema";
import { adaptUnifiedSuggestion } from "../app/services/catalog-review/engine-adapter.server";
const base = {
  productId: "gid://shopify/Product/1",
  productTitle: "Prep table",
  expectedBefore: "Prep table",
  proposedValue: "208V prep table",
  quote: "Prep table",
  snapshotHash: "a".repeat(64),
  reason: "Show the supplied utility specification.",
};
test("actual engine core suggestions become explicit product targets without trusting default scores", () => {
  const raw = formatCoreSuggestion({ ...base, field: "title" });
  const result = adaptUnifiedSuggestion(raw);
  assert.deepEqual(result.proposal.target, {
    kind: "product_field",
    field: "title",
  });
  assert.equal(result.proposal.evidence.source, "store_title");
  assert.equal(result.proposal.confidence, undefined);
  assert.equal(result.proposal.impact, undefined);
  assert.equal(result.warnings.length, 2);
});
test("explicitly explained scores and exact variant barcodes are preserved", () => {
  const raw = formatCoreSuggestion({
    ...base,
    field: "barcode",
    variantId: "gid://shopify/ProductVariant/2",
    variantTitle: "208V",
    proposedValue: "00012345678905",
  });
  const result = adaptUnifiedSuggestion({
    ...raw,
    impactReason: "Missing identifier",
    confidenceReason: "Reported source match, not calibrated",
  });
  assert.deepEqual(result.proposal.target, {
    kind: "variant_field",
    field: "barcode",
  });
  assert.equal(result.proposal.proposedValue, "00012345678905");
  assert.equal(result.proposal.confidence, 1);
});
test("engine technical attributes retain schema labels and never acquire write eligibility", () => {
  const raw = formatMetafieldSuggestion({
    ...base,
    attributeKey: "voltage",
    proposedValue: "208",
    quote: "208V",
  });
  const result = adaptUnifiedSuggestion(raw);
  assert.equal(result.proposal.target.kind, "metafield");
  assert.equal(result.proposal.label, "Voltage (V)");
  assert.equal(result.proposal.evidence.source, "store_description");
  assert.ok(!("eligible" in result.proposal));
});
test("inferred facts, unsupported core fields and incompatible hashes stay blocked", () => {
  const raw = formatCoreSuggestion({ ...base, field: "title" });
  assert.throws(
    () =>
      adaptUnifiedSuggestion({
        ...raw,
        evidence: { ...raw.evidence, source: "ai_inferred" },
      }),
    /inferred/,
  );
  assert.throws(() =>
    adaptUnifiedSuggestion({ ...raw, snapshotHash: "different-hash-format" }),
  );
  assert.throws(
    () =>
      adaptUnifiedSuggestion(formatCoreSuggestion({ ...base, field: "sku" })),
    /unsupported/,
  );
});

test("engine certification lists are valid display drafts, not invented scalar values", () => {
  const raw = formatMetafieldSuggestion({
    ...base,
    attributeKey: "certifications",
    proposedValue: '["NSF-7"]',
    quote: "NSF-7",
  });
  const result = adaptUnifiedSuggestion(raw);
  assert.equal(result.proposal.target.kind, "metafield");
  assert.equal(result.proposal.proposedValue, '["NSF-7"]');
  assert.throws(() =>
    adaptUnifiedSuggestion({ ...raw, proposedValue: "NSF-7" }),
  );
});
