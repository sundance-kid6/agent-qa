import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assessProduct,
  scanCatalog,
} from "../app/services/catalog-scan.server";
const product = {
  id: "p1",
  title: "Freezer",
  description: "115V freezer",
  vendor: "Maker",
  category: { name: "Freezers" },
  variants: {
    nodes: [{ id: "v1", sku: "F1", barcode: "123" }],
    pageInfo: { hasNextPage: false },
  },
};
test("complete presence is not a certification or ranking claim", () => {
  const result = assessProduct(product);
  assert.equal(result.coveragePercent, 100);
  assert.deepEqual(result.issues, []);
});
test("missing facts are review issues, never invented", () => {
  const result = assessProduct({
    ...product,
    vendor: " ",
    variants: {
      nodes: [{ id: "v1", sku: null, barcode: null }],
      pageInfo: { hasNextPage: false },
    },
  });
  assert.equal(result.issues.length, 3);
  assert.equal(
    result.checks.find((c) => c.field === "barcode")?.status,
    "missing",
  );
});
test("truncated variants remain unverified even when sample is populated", () => {
  const result = assessProduct({
    ...product,
    variants: { ...product.variants, pageInfo: { hasNextPage: true } },
  });
  assert.equal(
    result.checks.find((c) => c.field === "sku")?.status,
    "unverified",
  );
  assert.equal(result.coveragePercent, 67);
});
test("known missing variant wins over incomplete sample", () => {
  const result = assessProduct({
    ...product,
    variants: {
      nodes: [{ id: "v1", sku: null, barcode: "123" }],
      pageInfo: { hasNextPage: true },
    },
  });
  assert.equal(result.checks.find((c) => c.field === "sku")?.status, "missing");
});
const body = (shop = "sample.myshopify.com") => ({
  data: {
    shop: { myshopifyDomain: shop },
    products: {
      nodes: [product],
      pageInfo: { hasNextPage: true, endCursor: "cursor" },
    },
  },
  extensions: {
    cost: {
      requestedQueryCost: 40,
      actualQueryCost: 8,
      throttleStatus: {
        maximumAvailable: 2000,
        currentlyAvailable: 1992,
        restoreRate: 100,
      },
    },
  },
});
test("reads first 50 and preserves pagination and real cost", async () => {
  let variables: unknown;
  const report = await scanCatalog(
    {
      graphql: async (_q, options) => {
        variables = options.variables;
        return { ok: true, json: async () => body() };
      },
    },
    "sample.myshopify.com",
  );
  assert.deepEqual(variables, { first: 50 });
  assert.equal(report.products.length, 1);
  assert.equal(report.moreProducts, true);
  assert.equal(report.budget?.actualQueryCost, 8);
  assert.equal(report.schemaVersion, "catalog-coverage-v1");
});
test("empty catalog has no misleading perfect score", async () => {
  const b = body();
  b.data.products.nodes = [];
  const report = await scanCatalog(
    { graphql: async () => ({ ok: true, json: async () => b }) },
    "sample.myshopify.com",
  );
  assert.equal(report.coveragePercent, null);
});
test("tenant mismatch fails closed", async () => {
  await assert.rejects(
    () =>
      scanCatalog(
        {
          graphql: async () => ({
            ok: true,
            json: async () => body("other.myshopify.com"),
          }),
        },
        "sample.myshopify.com",
      ),
    /different store/,
  );
});
test("partial GraphQL errors and transport failures are not valid reports", async () => {
  await assert.rejects(() =>
    scanCatalog(
      {
        graphql: async () => ({
          ok: true,
          json: async () => ({ ...body(), errors: [{ message: "denied" }] }),
        }),
      },
      "sample.myshopify.com",
    ),
  );
  await assert.rejects(() =>
    scanCatalog(
      { graphql: async () => ({ ok: false, json: async () => body() }) },
      "sample.myshopify.com",
    ),
  );
});

test("50-product page caps the review list at ten and retains individual checks", async () => {
  const b = body();
  b.data.products.nodes = Array.from({ length: 50 }, (_, i) => ({
    ...product,
    id: `p${i}`,
    vendor: "",
  }));
  const report = await scanCatalog(
    { graphql: async () => ({ ok: true, json: async () => b }) },
    "sample.myshopify.com",
  );
  assert.equal(report.products.length, 50);
  assert.equal(report.topIssues.length, 10);
  assert.equal(report.products[49].checks.length, 6);
});
