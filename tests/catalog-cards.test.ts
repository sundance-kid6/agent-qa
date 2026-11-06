import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EngineProposalCard,
  ProposalScores,
} from "../app/components/catalog-proposal-card";
import { engineProposalSchema } from "../app/services/catalog-review/proposal-contract";
import { draft } from "./fixtures/catalog-proposal-v2";
test("native descriptions render as text, never injected storefront HTML", () => {
  const proposal = engineProposalSchema.parse(
    draft({
      target: { kind: "product_field", field: "descriptionHtml" },
      label: "Store description",
      proposedValue: '<img src=x onerror="alert(1)">',
    }),
  );
  const html = renderToStaticMarkup(
    createElement(EngineProposalCard, { proposal, status: "engine_draft" }),
  );
  assert.ok(html.includes("Product details: descriptionHtml"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("review-only"));
  assert.ok(!html.includes("<form"));
  assert.ok(!html.includes("<button"));
});
test("variant labels and source evidence stay visible without guessing missing scores", () => {
  const proposal = engineProposalSchema.parse(
    draft({
      variantId: "gid://shopify/ProductVariant/2",
      variantTitle: "208V configuration",
      target: { kind: "variant_field", field: "barcode" },
      confidence: undefined,
      confidenceReason: undefined,
    }),
  );
  const html = renderToStaticMarkup(
    createElement(EngineProposalCard, { proposal, status: "engine_draft" }),
  );
  assert.ok(html.includes("208V configuration"));
  assert.ok(html.includes("Variant details: barcode"));
  assert.ok(html.includes("Not supplied"));
  assert.ok(html.includes("Source ("));
  const legacy = renderToStaticMarkup(createElement(ProposalScores));
  assert.ok(legacy.includes("Not assessed"));
  assert.ok(!legacy.includes("0%"));
});
