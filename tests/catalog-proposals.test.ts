import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSuggestions,
  validateMerchantValue,
  sourceFingerprint,
  type SourceProduct,
} from "../app/services/catalog-review/engine";
const source: SourceProduct = {
  id: "p1",
  title: "Commercial range",
  description: "Electrical: 208V, 3 phase. Heat output: 30,000 BTU/hr.",
  updatedAt: "2026-11-06",
  metafields: {},
  variants: [
    { id: "v1", title: "Default", selectedOptions: [], metafields: {} },
  ],
  moreVariants: false,
};
test("extracts only supported facts with exact source quotes", () => {
  const result = buildSuggestions([source]);
  assert.equal(result.proposals.length, 3);
  assert.deepEqual(
    result.proposals.map((p) => p.proposedValue),
    ["208", "3", "30000"],
  );
  for (const p of result.proposals) {
    assert.ok(source.description.includes(p.evidence.quote));
    assert.equal(p.evidence.field, "description");
    assert.equal(p.productId, source.id);
    assert.equal(p.variantId, null);
  }
});
test("missing facts stay unresolved, not invented", () => {
  const result = buildSuggestions([
    { ...source, description: "Restaurant range with stainless steel finish." },
  ]);
  assert.equal(result.proposals.length, 0);
  assert.equal(result.unresolved.length, 3);
});
test("conflicting voltage and ranges are not inferred", () => {
  for (const description of [
    "Electrical: 115V or 208V.",
    "Electrical: 208/230V.",
    "Electrical: 208–240 V.",
    "Not compatible with 208V.",
  ]) {
    const result = buildSuggestions([{ ...source, description }]);
    assert.equal(
      result.proposals.filter((p) => p.field === "voltage").length,
      0,
      description,
    );
  }
});
test("alternatives and ranges with a shared unit stay unresolved", () => {
  for (const description of [
    "1 or 3 phase.",
    "30,000 or 40,000 BTU/hr.",
    "30,000 to 40,000 BTU/hr.",
    "Between 30,000 and 40,000 BTU/hr.",
  ]) {
    const result = buildSuggestions([{ ...source, description }]);
    assert.equal(result.proposals.length, 0, description);
  }
});
test("variant descriptions never become shared product facts", () => {
  const variants = [
    {
      ...source.variants[0],
      id: "v1",
      selectedOptions: [{ name: "Voltage", value: "115V" }],
    },
    {
      ...source.variants[0],
      id: "v2",
      selectedOptions: [{ name: "Voltage", value: "208V" }],
    },
  ];
  const result = buildSuggestions([{ ...source, variants }]);
  assert.equal(result.proposals.length, 2);
  assert.deepEqual(
    result.proposals.map((p) => p.variantId),
    ["v1", "v2"],
  );
  assert.deepEqual(
    result.proposals.map((p) => p.proposedValue),
    ["115", "208"],
  );
});
test("partial variant list does not authorize product-level inference", () => {
  const result = buildSuggestions([{ ...source, moreVariants: true }]);
  assert.equal(result.proposals.length, 0);
});
test("already matching metafields do not create duplicate suggestions", () => {
  const result = buildSuggestions([
    {
      ...source,
      metafields: {
        voltage: { value: "208", type: "number_decimal" },
        phase: { value: "3", type: "number_integer" },
        btu: { value: "30000", type: "number_decimal" },
      },
    },
  ]);
  assert.equal(result.proposals.length, 0);
});
test("explicit existing field type mismatch needs review rather than auto approval", () => {
  const result = buildSuggestions([
    {
      ...source,
      metafields: { voltage: { value: "115", type: "single_line_text_field" } },
    },
  ]);
  assert.equal(
    result.proposals.find((p) => p.field === "voltage")?.eligible,
    false,
  );
});
test("owner values are strictly parsed, not evaluated as code or free text", () => {
  assert.equal(validateMerchantValue("voltage", "230"), "230");
  assert.equal(validateMerchantValue("phase", "3"), "3");
  for (const [field, value] of [
    ["voltage", "guess 230"],
    ["phase", "2"],
    ["btu", "-30"],
    ["voltage", "99999999999999999"],
  ] as const)
    assert.throws(() => validateMerchantValue(field, value));
});
test("snapshot fingerprint includes variant assignments and current values", () => {
  assert.notEqual(
    sourceFingerprint(source),
    sourceFingerprint({ ...source, description: "Changed" }),
  );
  assert.notEqual(
    sourceFingerprint(source),
    sourceFingerprint({
      ...source,
      variants: [{ ...source.variants[0], id: "v2" }],
    }),
  );
});

test("a single variant option conflicts with description instead of authorizing a shared value", () => {
  const result = buildSuggestions([
    {
      ...source,
      variants: [
        {
          ...source.variants[0],
          selectedOptions: [{ name: "Voltage", value: "115V" }],
        },
      ],
    },
  ]);
  assert.equal(result.proposals.filter((p) => p.field === "voltage").length, 0);
});
test("energy in BTU alone cannot be written as BTU per hour", () => {
  const result = buildSuggestions([
    { ...source, description: "Stored energy: 30,000 BTU." },
  ]);
  assert.equal(result.proposals.filter((p) => p.field === "btu").length, 0);
});
