import test from "node:test";
import assert from "node:assert/strict";
import { readCatalog, type CatalogReader } from "../app/services/catalog.server.ts";
import { requireLocalPreview } from "../app/services/preview.server.ts";

const empty = { data: { products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } };
function reader(body: unknown, ok = true): CatalogReader {
  return { async graphql() { return { ok, async json() { return body; } }; } };
}
test("catalog query is read-only and carries search and pagination as variables", async () => {
  let calls = 0;
  const admin: CatalogReader = { async graphql(query, options) {
    calls++;
    assert.match(query, /query Dev2Catalog/);
    assert.doesNotMatch(query, /mutation/);
    assert.deepEqual(options.variables, { first: 25, after: "cursor-1", query: "sku:OVEN" });
    return { ok: true, async json() { return empty; } };
  } };
  const data = await readCatalog(admin, new URLSearchParams({ q: "sku:OVEN", after: "cursor-1" }));
  assert.equal(calls, 1); assert.deepEqual(data.nodes, []);
});
test("HTTP failure is not represented as an empty catalog", async () => {
  await assert.rejects(readCatalog(reader(empty, false), new URLSearchParams()));
});
test("GraphQL errors fail even if partial product data is supplied", async () => {
  await assert.rejects(readCatalog(reader({ ...empty, errors: [{ message: "Access denied" }] }), new URLSearchParams()));
});
test("malformed responses fail instead of showing fabricated data", async () => {
  await assert.rejects(readCatalog(reader({ data: null }), new URLSearchParams()));
});
test("variant identities remain distinct and null SKU is accepted", async () => {
  const product = { id: "gid://shopify/Product/1", title: "Oven", handle: "oven", status: "ACTIVE", variants: { nodes: [{ id: "gid://shopify/ProductVariant/2", title: "208 V", sku: null }, { id: "gid://shopify/ProductVariant/3", title: "240 V", sku: "OV-240" }] } };
  const result = await readCatalog(reader({ data: { products: { ...empty.data.products, nodes: [product] } } }), new URLSearchParams());
  assert.deepEqual(result.nodes[0], product);
});
test("preview is inaccessible in production even when its flag is set", () => {
  assert.throws(() => requireLocalPreview({ NODE_ENV: "production", DEV2_PREVIEW: "1" }), (e: unknown) => e instanceof Response && e.status === 404);
});
test("preview requires explicit local enablement", () => {
  assert.throws(() => requireLocalPreview({ NODE_ENV: "development" }));
  assert.doesNotThrow(() => requireLocalPreview({ NODE_ENV: "development", DEV2_PREVIEW: "1" }));
});
