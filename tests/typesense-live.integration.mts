import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  ensureSearchIndex,
  indexRecords,
  importSearchRecords,
  searchProductIds,
  purgeSearchIndexes,
  typesenseRequest,
  indexName,
} from "../app/services/catalog-search/typesense.server.ts";
if (process.env.TYPESENSE_URL !== "http://127.0.0.1:18108")
  throw Error("Live integration requires isolated localhost Typesense.");
const shop = `live-${randomUUID()}.myshopify.com`,
  other = `other-${randomUUID()}.myshopify.com`,
  run = randomUUID();
after(async () => {
  await purgeSearchIndexes(shop);
  await purgeSearchIndexes(other);
});
test("real Typesense handles typos, exact SKUs, category/brand filters, grouping and pagination without crossing stores", async () => {
  await ensureSearchIndex(shop, run);
  await ensureSearchIndex(other, run);
  const records = [];
  for (let i = 1; i <= 60; i++)
    records.push(
      ...indexRecords(
        {
          id: `gid://shopify/Product/${i}`,
          title: `Commercial Refrigerator QA-${String(i).padStart(5, "0")}`,
          vendor: i % 2 ? "Apex" : "Beacon",
          productType: "Refrigerators",
          category: {
            id: "gid://shopify/TaxonomyCategory/aa-1",
            name: "Refrigerators",
          },
        },
        [
          { id: `v-${i}-1`, sku: `EXACT-${String(i).padStart(5, "0")}` },
          {
            id: `v-${i}-2`,
            sku: `SECOND-${i}`,
            title: "Special configuration",
          },
        ],
        true,
      ),
    );
  await importSearchRecords(shop, run, records);
  await importSearchRecords(
    other,
    run,
    indexRecords(
      {
        id: "gid://shopify/Product/99999",
        title: "Commercial Refrigerator secret other store",
        vendor: "Other",
      },
      [],
      true,
    ),
  );
  const typo = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "refrgerator" }),
  );
  assert.equal(typo.ids.length, 25);
  assert.equal(typo.hasNextPage, true);
  assert.ok(!typo.ids.includes("gid://shopify/Product/99999"));
  const second = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "refrgerator", after: typo.endCursor }),
  );
  assert.equal(second.ids.length, 25);
  assert.equal(new Set([...typo.ids, ...second.ids]).size, 50);
  const third = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "refrgerator", after: second.endCursor }),
  );
  assert.equal(third.ids.length, 10);
  assert.equal(third.hasNextPage, false);
  const sku = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "EXACT-00060" }),
  );
  assert.deepEqual(sku.ids, ["gid://shopify/Product/60"]);
  const nonexistent = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "EXACT-00061" }),
  );
  assert.deepEqual(nonexistent.ids, []);
  const filter = await searchProductIds(
    shop,
    run,
    new URLSearchParams({
      q: "refrigerator",
      vendor: "Beacon",
      categoryId: "aa-1",
    }),
  );
  assert.ok(filter.ids.every((id) => Number(id.split("/").at(-1)) % 2 === 0));
  const variantTitle = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "Special configuration" }),
  );
  assert.equal(variantTitle.ids.length, 25);
  const injection = await searchProductIds(
    shop,
    run,
    new URLSearchParams({ q: "*", vendor: "Apex` || product_id:*" }),
  );
  assert.deepEqual(injection.ids, []);
});
