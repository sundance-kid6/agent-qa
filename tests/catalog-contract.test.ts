import { test } from "node:test";
import assert from "node:assert/strict";
import {
  engineProposalSchema,
  parseSavedProposal,
  rankedProposalRows,
  proposalTargetKey,
} from "../app/services/catalog-review/proposal-contract";
const productId = "gid://shopify/Product/1";
const variantId = "gid://shopify/ProductVariant/2";
import { draft } from "./fixtures/catalog-proposal-v2";
test("native fields and metafields have separate explicit targets", () => {
  for (const field of ["title", "descriptionHtml"])
    assert.equal(
      engineProposalSchema.parse(
        draft({ target: { kind: "product_field", field } }),
      ).target.kind,
      "product_field",
    );
  const barcode = engineProposalSchema.parse(
    draft({
      variantId,
      variantTitle: "208V",
      target: { kind: "variant_field", field: "barcode" },
      proposedValue: "00012345678905",
    }),
  );
  assert.equal(barcode.proposedValue, "00012345678905");
  const meta = engineProposalSchema.parse(
    draft({
      target: {
        kind: "metafield",
        owner: "product",
        namespace: "specs",
        key: "material",
        type: "single_line_text_field",
      },
      label: "Upholstery material",
      proposedValue: "Cotton",
    }),
  );
  assert.equal(meta.label, "Upholstery material");
});
test("barcodes require an exact variant and cannot be product fields", () => {
  assert.equal(
    engineProposalSchema.safeParse(
      draft({ target: { kind: "variant_field", field: "barcode" } }),
    ).success,
    false,
  );
  assert.equal(
    engineProposalSchema.safeParse(
      draft({ target: { kind: "product_field", field: "barcode" } }),
    ).success,
    false,
  );
  assert.equal(
    engineProposalSchema.safeParse(
      draft({ variantId, target: { kind: "product_field", field: "title" } }),
    ).success,
    false,
  );
});
test("metafield ownership, reserved namespaces and unrecognized types fail validation", () => {
  for (const namespace of ["core", "shopify", "app--123--private", "$app"])
    assert.equal(
      engineProposalSchema.safeParse(
        draft({
          target: {
            kind: "metafield",
            owner: "product",
            namespace,
            key: "voltage",
            type: "number_decimal",
          },
        }),
      ).success,
      false,
    );
  assert.equal(
    engineProposalSchema.safeParse(
      draft({
        target: {
          kind: "metafield",
          owner: "variant",
          namespace: "specs",
          key: "voltage",
          type: "number_decimal",
        },
      }),
    ).success,
    false,
  );
  assert.equal(
    engineProposalSchema.safeParse(
      draft({
        target: {
          kind: "metafield",
          owner: "product",
          namespace: "specs",
          key: "voltage",
          type: "executable",
        },
      }),
    ).success,
    false,
  );
});
test("scores must be bounded and explained, and missing scores stay unknown", () => {
  for (const confidence of [-1, 1.01, NaN, "0.9"])
    assert.equal(
      engineProposalSchema.safeParse(draft({ confidence })).success,
      false,
    );
  assert.equal(
    engineProposalSchema.safeParse(draft({ impactReason: "" })).success,
    false,
  );
  assert.equal(
    engineProposalSchema.safeParse(draft({ confidenceReason: "" })).success,
    false,
  );
  const p = engineProposalSchema.parse(
    draft({
      impact: undefined,
      impactReason: undefined,
      confidence: undefined,
      confidenceReason: undefined,
    }),
  );
  assert.equal(p.confidence, undefined);
  assert.equal(p.impact, undefined);
});
test("raw unknown versions and malformed JSON cannot masquerade as legacy suggestions", () => {
  assert.equal(parseSavedProposal("{bad").format, "invalid");
  assert.equal(
    parseSavedProposal(JSON.stringify(draft({ schemaVersion: "v99" }))).format,
    "invalid",
  );
  assert.equal(parseSavedProposal(JSON.stringify(draft())).format, "v2");
});
test("target keys distinguish product, variant and metafield destinations", () => {
  const a = engineProposalSchema.parse(draft());
  const b = engineProposalSchema.parse(
    draft({
      variantId,
      variantTitle: "208V",
      target: { kind: "variant_field", field: "barcode" },
    }),
  );
  const c = engineProposalSchema.parse(
    draft({
      target: {
        kind: "metafield",
        owner: "product",
        namespace: "specs",
        key: "title",
        type: "single_line_text_field",
      },
    }),
  );
  assert.equal(new Set([a, b, c].map(proposalTargetKey)).size, 3);
});
test("top ten ranking is stable, prioritizes impact, and keeps every remaining row", () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({
    id: String(i).padStart(2, "0"),
    proposalJson: JSON.stringify(
      draft({
        impact: i < 2 ? "high" : "low",
        confidence: i === 1 ? 0.99 : 0.92,
      }),
    ),
  }));
  const ranked = rankedProposalRows(rows.reverse());
  assert.equal(ranked.length, 13);
  assert.deepEqual(
    ranked.slice(0, 2).map((x) => x.row.id),
    ["01", "00"],
  );
  assert.equal(ranked.slice(0, 10).length, 10);
  assert.equal(ranked.slice(10).length, 3);
  assert.deepEqual(
    ranked.map((x) => x.row.id),
    rankedProposalRows(rows.reverse()).map((x) => x.row.id),
  );
});

test("typed metafield drafts reject values incompatible with their declared type", () => {
  for (const [type, proposedValue] of [
    ["number_integer", "1.5"],
    ["number_decimal", "208 volts"],
    ["boolean", "maybe"],
    ["single_line_text_field", "line one\nline two"],
  ]) {
    assert.equal(
      engineProposalSchema.safeParse(
        draft({
          target: {
            kind: "metafield",
            owner: "product",
            namespace: "specs",
            key: "example",
            type,
          },
          proposedValue,
        }),
      ).success,
      false,
    );
  }
});
