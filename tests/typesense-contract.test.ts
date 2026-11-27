import test from "node:test";
import assert from "node:assert/strict";
import {
  indexName,
  indexRecords,
  searchParameters,
  importSearchRecords,
  typesenseRequest,
  filterKey,
} from "../app/services/catalog-search/typesense.server";
test("shop collections and variant documents have deterministic, separated identities", () => {
  assert.notEqual(
    indexName("a.myshopify.com", "run1"),
    indexName("b.myshopify.com", "run1"),
  );
  assert.notEqual(
    indexName("a.myshopify.com", "run1"),
    indexName("a.myshopify.com", "run2"),
  );
  assert.throws(() => indexName("../bad", "run1"));
  const p = {
    id: "gid://shopify/Product/1",
    title: "Refrigerator",
    vendor: "A",
  };
  const records = indexRecords(
    p,
    [
      { id: "v1", sku: "QA-10000" },
      { id: "v2", sku: "QA-10001" },
    ],
    true,
  );
  assert.equal(new Set(records.map((r) => r.id)).size, 3);
  assert.ok(records.every((r) => r.product_id === p.id));
});
test("search preserves exact numeric identities and constrains user filters as literal values", () => {
  const params = searchParameters(
    new URLSearchParams({
      q: "refrgerator",
      vendor: "A` || product_id:*",
      categoryId: "gc",
    }),
  );
  assert.equal(params.get("num_typos"), "0,2,2,1,1,1");
  assert.equal(params.get("enable_typos_for_alpha_numerical_tokens"), "false");
  assert.equal(params.get("drop_tokens_threshold"), "0");
  assert.equal(params.get("group_by"), "product_id");
  assert.equal(
    params.get("filter_by"),
    `vendor_key:=${filterKey("A` || product_id:*")} && category_key:=${filterKey("gc")}`,
  );
  assert.throws(() =>
    searchParameters(new URLSearchParams({ after: "ts:NaN" })),
  );
});
test("partial import errors, redirects, and oversize responses fail without exposing service bodies or keys", async () => {
  process.env.TYPESENSE_URL = "http://127.0.0.1:18108";
  process.env.TYPESENSE_API_KEY = "test-only";
  const records = indexRecords(
    { id: "gid://shopify/Product/1", title: "Test", vendor: "A" },
    [],
    true,
  );
  await assert.rejects(
    importSearchRecords(
      "a.myshopify.com",
      "run1",
      records,
      (async () =>
        new Response(
          '{"success":false,"error":"private detail"}',
        )) as typeof fetch,
    ),
    /unavailable/,
  );
  await assert.rejects(
    typesenseRequest("/collections", {}, (async (_, init) => {
      assert.equal(init?.redirect, "error");
      return new Response("private detail", { status: 401 });
    }) as typeof fetch),
    /unavailable/,
  );
  await assert.rejects(
    typesenseRequest(
      "/collections",
      {},
      (async () => new Response("x".repeat(2_000_001))) as typeof fetch,
    ),
    /unavailable/,
  );
  delete process.env.TYPESENSE_URL;
  delete process.env.TYPESENSE_API_KEY;
});
