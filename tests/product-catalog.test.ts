import test from "node:test";
import assert from "node:assert/strict";
import {
  readProductSample,
  factsHash,
} from "../app/services/products/catalog.server";
import fixture from "../app/fixtures/product-demo.json";
import { body, response } from "./fixtures/product-body";
test("normalizes original product facts and retains cost metadata", async () => {
  const r = await readProductSample(
    { graphql: async () => response(body()) },
    "demo.myshopify.com",
  );
  assert.equal(r.products.length, 10);
  assert.equal(factsHash(r.products), factsHash(fixture.products));
  assert.equal(r.cost?.actualQueryCost, 32);
});
test("rejects truth for another tenant", async () => {
  await assert.rejects(() =>
    readProductSample(
      { graphql: async () => response(body("other.myshopify.com")) },
      "demo.myshopify.com",
    ),
  );
});
test("does not silently grade a truncated variant list", async () => {
  const b = body();
  b.data.products.nodes[0].variants.pageInfo.hasNextPage = true;
  await assert.rejects(() =>
    readProductSample(
      { graphql: async () => response(b) },
      "demo.myshopify.com",
    ),
  );
});
test("rejects GraphQL errors instead of returning an empty successful sample", async () => {
  await assert.rejects(() =>
    readProductSample(
      { graphql: async () => response({ errors: [{ message: "Denied" }] }) },
      "demo.myshopify.com",
    ),
  );
});
test("source fingerprint ignores response ordering but detects changed facts", () => {
  assert.equal(
    factsHash(fixture.products),
    factsHash([...fixture.products].reverse()),
  );
  const changed = structuredClone(fixture.products);
  changed[0].variants[0].price = "1.00";
  assert.notEqual(factsHash(fixture.products), factsHash(changed));
});
test("normalizes observed Shopify dimension JSON without discarding extra source fields", async () => {
  const b = body();
  const p = b.data.products.nodes.find(
    (p) => p.handle === "the-complete-snowboard",
  )!;
  p.metafields.nodes = [
    {
      namespace: "test_data",
      key: "snowboard_length",
      value: '{"value":159.0,"unit":"CENTIMETERS"}',
      type: "dimension",
    } as any,
    { namespace: "global", key: "title_tag", value: "Complete Snowboard" },
  ];
  const r = await readProductSample(
    { graphql: async () => response(b) },
    "demo.myshopify.com",
  );
  const x = r.products.find((p) => p.handle === "the-complete-snowboard")!;
  assert.equal(x.metafields["test_data.snowboard_length"], "159cm");
  assert.equal(x.metafields["global.title_tag"], "Complete Snowboard");
});
