import test from "node:test";
import assert from "node:assert/strict";
import { selectByNumericConstraints } from "../app/services/products/numeric-constraints.mjs";
const products = [
  {
    handle: "pump-a",
    productType: "pump",
    vendor: "Example Supply",
    metafields: { "Pump length": "120cm" },
    variants: [
      { price: "79.95", options: { Size: "Small" }, sku: "A", barcode: "" },
    ],
  },
  {
    handle: "pump-b",
    productType: "pump",
    vendor: "Example Supply",
    metafields: { "Pump length": "1.2m" },
    variants: [
      { price: "100.00", options: { Size: "Large" }, sku: "B", barcode: "" },
    ],
  },
  {
    handle: "pump-c",
    productType: "pump",
    vendor: "Other Supply",
    metafields: { "Pump length": "1200mm" },
    variants: [
      { price: "60.00", options: { Size: "Standard" }, sku: "C", barcode: "" },
    ],
  },
  {
    handle: "pump-unknown",
    productType: "pump",
    vendor: "Example Supply",
    metafields: {},
    variants: [{ price: "50.00", options: {}, sku: "D", barcode: "" }],
  },
];
const run = (q) => selectByNumericConstraints(q, products);
const handles = (q) => run(q).answer.matches.map((x) => x.handle);
test("finds all length and price matches without model candidates", () =>
  assert.deepEqual(
    handles("Which pumps are listed as 120 cm long and priced below 100?"),
    ["pump-a", "pump-c"],
  ));
test("excludes an over-budget vendor match", () =>
  assert.deepEqual(
    handles("Show me pumps from Example Supply priced below 90."),
    ["pump-a", "pump-unknown"],
  ));
test("strict less-than excludes equality", () =>
  assert.ok(!handles("Show pumps priced below 100.").includes("pump-b")));
test("inclusive budget includes equality", () =>
  assert.ok(handles("Show pumps priced at most 100.").includes("pump-b")));
test("supports lower price bounds", () =>
  assert.deepEqual(handles("Show pumps priced above 79.95."), ["pump-b"]));
test("normalizes length units from source facts", () =>
  assert.deepEqual(
    handles("Show pumps listed as 1.2 m long and priced below 101."),
    ["pump-a", "pump-b", "pump-c"],
  ));
test("does not guess missing length", () =>
  assert.ok(
    !handles("Show pumps listed as 120 cm long and priced below 101.").includes(
      "pump-unknown",
    ),
  ));
test("no known match is distinct from missing evidence", () =>
  assert.equal(run("Show pumps priced below 1.").answer.status, "no_matches"));
test("unrecognized extra conditions require review instead of being dropped", () =>
  assert.equal(
    run("Show waterproof pumps priced below 100.").requiresReview,
    true,
  ));
test("does not change nonnumeric questions", () =>
  assert.equal(run("Which pump has SKU A?"), null));
test("emits evidence for the qualifying variant only", () => {
  const p = {
    ...products[0],
    variants: [
      { price: "150.00", options: { Size: "Large" } },
      { price: "50.00", options: { Size: "Small" } },
    ],
  };
  const r = selectByNumericConstraints("Show pumps priced below 100.", [p]);
  assert.deepEqual(r.answer.matches[0].variantOptions, { Size: "Small" });
  assert.equal(r.answer.matches[0].evidence[0].value, "50.00");
});
test("conflicting source lengths cannot be treated as a match", () => {
  const p = {
    ...products[0],
    metafields: { "Pump length": "120cm", "Other length": "140cm" },
  };
  assert.equal(
    selectByNumericConstraints(
      "Show pumps listed as 120 cm long and priced below 100.",
      [p],
    ).answer.status,
    "insufficient_evidence",
  );
});
test("does not assume currency when source currency is not established", () =>
  assert.equal(run("Show pumps priced below $100.").requiresReview, true));

test("restricts numeric matching to the requested source product type", () => {
  const other = { ...products[0], handle: "hose", productType: "hose" };
  const r = selectByNumericConstraints("Show pumps priced below 100.", [
    products[0],
    other,
  ]);
  assert.deepEqual(
    r.answer.matches.map((x) => x.handle),
    ["pump-a"],
  );
});
