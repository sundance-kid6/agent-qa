import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
if (process.env.TYPESENSE_URL !== "http://127.0.0.1:18108")
  throw Error("Use isolated localhost Typesense.");
const dir = mkdtempSync(join(tmpdir(), "typesense-workflow-"));
writeFileSync(join(dir, "test.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "test.db");
execFileSync(
  process.execPath,
  [
    resolve("node_modules/prisma/build/index.js"),
    "db",
    "push",
    "--schema",
    "app/db/schema.prisma",
    "--skip-generate",
  ],
  { env: process.env, stdio: "pipe" },
);
const { default: db } = await import("../app/db.server.ts");
const { queueRun, disableShop } =
  await import("../app/services/qa/store.server.ts");
const { executeCatalogCoverage } =
  await import("../app/services/catalog-coverage/worker.server.ts");
const { readSearchableCatalog, readSearchSuggestions } =
  await import("../app/services/catalog-search/reader.server.ts");
const { indexName, typesenseRequest } =
  await import("../app/services/catalog-search/typesense.server.ts");
const { CATALOG_COVERAGE_TRIGGER } =
  await import("../app/services/catalog-coverage/contract.ts");
const shop = `workflow-${randomUUID()}.myshopify.com`;
const extraShops: string[] = [];
let livePrice = "1299.00",
  deleted = false,
  hydrations = 0,
  fallbacks = 0;
function product(n: number) {
  return {
    id: `gid://shopify/Product/${n}`,
    title: `Commercial Refrigerator QA-${n}`,
    handle: `qa-${n}`,
    status: "DRAFT",
    description: "Synthetic test",
    vendor: "Apex",
    productType: "Refrigerators",
    category: {
      id: "gid://shopify/TaxonomyCategory/aa-1",
      name: "Refrigerators",
      fullName: "Equipment > Refrigerators",
    },
    featuredImage: null,
    variants: {
      nodes: [
        {
          id: `v-${n}`,
          title: "Standard",
          sku: `SKU-${n}`,
          barcode: "test",
          price: livePrice,
        },
      ],
      pageInfo: { hasNextPage: n === 1, endCursor: `v-${n}` },
    },
  };
}
const admin = {
  graphql: async (query: string, options?: any) => {
    if (query.includes("TypesenseProductDetails")) {
      hydrations++;
      const ids = JSON.parse(query.match(/nodes\(ids:(\[.*?\])\)/)![1]);
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { currencyCode: "USD" },
            nodes: ids.map((id: string) =>
              deleted ? null : product(Number(id.split("/").at(-1))),
            ),
          },
        }),
      };
    }
    if (query.includes("Dev2Catalog")) {
      fallbacks++;
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { currencyCode: "USD" },
            products: {
              nodes: [product(80)],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        }),
      };
    }
    if (query.includes("CoverageVariants"))
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            product: {
              id: "gid://shopify/Product/1",
              variants: {
                nodes: [
                  { id: "v-late", sku: "LATE-UNIQUE-999", barcode: "test" },
                ],
                pageInfo: { hasNextPage: false, endCursor: "v-late" },
              },
            },
          },
        }),
      };
    const offset = Number(options.variables.after ?? 0),
      end = Math.min(600, offset + 25);
    return {
      ok: true,
      json: async () => ({
        data: {
          shop: { myshopifyDomain: shop },
          products: {
            nodes: Array.from({ length: end - offset }, (_, i) =>
              product(offset + i + 1),
            ),
            pageInfo: { hasNextPage: end < 600, endCursor: String(end) },
          },
        },
      }),
    };
  },
};
after(async () => {
  await disableShop(shop, true);
  for (const domain of extraShops) await disableShop(domain, true);
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

test("two store lifecycles keep overlapping IDs isolated through updates, outages, rebuilds and uninstall", async () => {
  const a = `sync-a-${randomUUID()}.myshopify.com`;
  const b = `sync-b-${randomUUID()}.myshopify.com`;
  extraShops.push(a, b);
  let aTitle = "Alpine refrigerator original", aPrice = "10.00";
  const fixture = (domain: string) => ({
    ...product(80), title: domain === a ? aTitle : "Beacon refrigerator private",
    vendor: domain === a ? "Alpine" : "Beacon",
    variants: { nodes: [{ id: "same-variant-id", title: "Standard", sku: "SHARED-EXACT", barcode: "test", price: domain === a ? aPrice : "20.00" }], pageInfo: { hasNextPage: false, endCursor: "same-variant-id" } },
  });
  const reader = (domain: string) => ({ graphql: async (query: string) => ({
    ok: true, json: async () => ({ data: {
      shop: { myshopifyDomain: domain, currencyCode: "USD" },
      ...(query.includes("TypesenseProductDetails") ? { nodes: [fixture(domain)] } : {
        products: { nodes: [fixture(domain)], pageInfo: { hasNextPage: false, endCursor: "80" } },
      }),
    } }),
  }) });
  const publish = async (domain: string) => {
    const run = await queueRun(domain, CATALOG_COVERAGE_TRIGGER);
    await executeCatalogCoverage(run.id, domain, async () => reader(domain));
    assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status, "complete");
    return run;
  };
  const firstA = await publish(a), firstB = await publish(b);
  const search = (domain: string, params = new URLSearchParams({ q: "SHARED-EXACT" })) => readSearchableCatalog(reader(domain), domain, params);
  const initialA = await search(a), initialB = await search(b);
  assert.equal(initialA.searchProvider, "typesense");
  assert.equal(initialB.searchProvider, "typesense");
  assert.equal(initialA.nodes[0].title, aTitle);
  assert.equal(initialB.nodes[0].title, "Beacon refrigerator private");
  assert.equal((await readSearchSuggestions(reader(a), a, new URLSearchParams({ q: "Beacon" }))).length, 0);
  const foreignCursor = await search(b, new URLSearchParams({ q: "SHARED-EXACT", after: `ts:${firstA.id}:2` }));
  assert.equal(foreignCursor.searchProvider, "shopify");
  assert.equal(foreignCursor.nodes[0].vendor, "Beacon");

  aTitle = "Alpine refrigerator renamed";
  aPrice = "15.00";
  // The separate authenticated webhook test verifies how this marker is set.
  await db.qASettings.update({ where: { shop: a }, data: { catalogChangedAt: new Date() } });
  const changed = await search(a);
  assert.equal(changed.searchProvider, "shopify");
  assert.match(changed.searchNotice, /Catalog changed/);
  assert.equal(changed.nodes[0].title, aTitle);
  assert.equal(changed.nodes[0].variants.nodes[0].price, "15.00");
  assert.equal((await search(b)).searchProvider, "typesense");
  assert.equal((await readSearchSuggestions(reader(a), a, new URLSearchParams({ q: "renamed" })))[0].title, aTitle);
  const rebuilt = await publish(a);
  assert.equal((await search(a)).searchProvider, "typesense");
  assert.equal((await search(a)).nodes[0].title, aTitle);
  // Pruning A's superseded generation must not delete B's generation.
  await assert.rejects(typesenseRequest(`/collections/${indexName(a, firstA.id)}`));
  await typesenseRequest(`/collections/${indexName(b, firstB.id)}`);

  const url = process.env.TYPESENSE_URL;
  process.env.TYPESENSE_URL = "http://127.0.0.1:1";
  try {
    for (const domain of [a, b]) {
      const fallback = await search(domain);
      assert.equal(fallback.searchProvider, "shopify");
      assert.match(fallback.searchNotice, /temporarily unavailable/);
      assert.equal(fallback.nodes[0].vendor, domain === a ? "Alpine" : "Beacon");
      const suggestions = await readSearchSuggestions(reader(domain), domain, new URLSearchParams({ q: "SHARED-EXACT" }));
      assert.equal(suggestions[0].vendor, domain === a ? "Alpine" : "Beacon");
    }
  } finally { process.env.TYPESENSE_URL = url; }
  assert.equal((await search(a)).searchProvider, "typesense");
  assert.equal((await search(b)).searchProvider, "typesense");

  await disableShop(a);
  await assert.rejects(typesenseRequest(`/collections/${indexName(a, rebuilt.id)}`));
  await assert.rejects(search(a), /installed/);
  assert.equal((await search(b)).nodes[0].title, "Beacon refrigerator private");
});
test("scan publishes only completed search generations, indexes later variant SKUs, hydrates live prices and handles changes/outages", async () => {
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  // No completed index: existing Shopify search remains available.
  assert.equal(
    (
      await readSearchableCatalog(
        admin,
        shop,
        new URLSearchParams({ q: "refrigerator" }),
      )
    ).searchProvider,
    "shopify",
  );
  let partialSeen = false;
  for (let i = 0; i < 20; i++) {
    const state = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
    if (state.status === "complete") break;
    assert.notEqual(state.status, "error");
    if (
      state.summaryJson &&
      JSON.parse(state.summaryJson).productsScanned > 0
    ) {
      partialSeen = true;
      assert.equal(
        (
          await readSearchableCatalog(
            admin,
            shop,
            new URLSearchParams({ q: "refrigerator" }),
          )
        ).searchProvider,
        "shopify",
        "Partial indexes must not be selected",
      );
    }
    await db.qARun.update({ where: { id: run.id }, data: { notBefore: null } });
    await executeCatalogCoverage(run.id, shop, async () => admin);
  }
  const saved = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(saved.status, "complete");
  assert.equal(partialSeen, true);
  assert.equal(JSON.parse(saved.summaryJson!).typesenseIndexed, true);
  const beforeSuggestions = hydrations;
  const suggestions = await readSearchSuggestions(
    admin,
    shop,
    new URLSearchParams({ q: "LATE-UNIQUE-999" }),
  );
  assert.equal(suggestions[0].id, "gid://shopify/Product/1");
  assert.equal(
    hydrations,
    beforeSuggestions,
    "Typing suggestions should not wait for Shopify hydration",
  );
  livePrice = "1399.00";
  const result = await readSearchableCatalog(
    admin,
    shop,
    new URLSearchParams({ q: "LATE-UNIQUE-999" }),
  );
  assert.equal(result.searchProvider, "typesense");
  assert.equal(result.nodes[0].id, "gid://shopify/Product/1");
  assert.equal(result.nodes[0].variants.nodes[0].price, "1399.00");
  assert.ok(hydrations > 0);
  deleted = true;
  assert.equal(
    (
      await readSearchableCatalog(
        admin,
        shop,
        new URLSearchParams({ q: "LATE-UNIQUE-999" }),
      )
    ).nodes.length,
    0,
  );
  deleted = false;
  await db.qASettings.update({
    where: { shop },
    data: { catalogChangedAt: new Date() },
  });
  const changed = await readSearchableCatalog(
    admin,
    shop,
    new URLSearchParams({ q: "refrgerator" }),
  );
  assert.equal(changed.searchProvider, "shopify");
  assert.match(changed.searchNotice, /Catalog changed/);
  await db.qASettings.update({
    where: { shop },
    data: { catalogChangedAt: null },
  });
  const original = process.env.TYPESENSE_URL;
  process.env.TYPESENSE_URL = "http://127.0.0.1:1";
  try {
    const unavailable = await readSearchableCatalog(
      admin,
      shop,
      new URLSearchParams({ q: "refrigerator", after: `ts:${run.id}:2` }),
    );
    assert.equal(unavailable.searchProvider, "shopify");
    assert.match(unavailable.searchNotice, /temporarily unavailable/);
  } finally {
    process.env.TYPESENSE_URL = original;
  }
  assert.ok(fallbacks >= 3);
  const retryRun = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const goodKey = process.env.TYPESENSE_API_KEY;
  process.env.TYPESENSE_API_KEY = "deliberately-invalid-test-key";
  try {
    await executeCatalogCoverage(retryRun.id, shop, async () => admin);
  } finally {
    process.env.TYPESENSE_API_KEY = goodKey;
  }
  const paused = await db.qARun.findUniqueOrThrow({
    where: { id: retryRun.id },
  });
  assert.equal(paused.status, "error");
  assert.ok(
    paused.discoveryJson,
    "Even a first-request search failure must retain a resumable checkpoint",
  );
  assert.equal(
    (
      await readSearchableCatalog(
        admin,
        shop,
        new URLSearchParams({ q: "LATE-UNIQUE-999" }),
      )
    ).searchProvider,
    "typesense",
    "A failed rebuild must preserve the previous completed search snapshot",
  );
  await queueRun(shop, CATALOG_COVERAGE_TRIGGER, retryRun.id);
  for (let i = 0; i < 20; i++) {
    const r = await db.qARun.findUniqueOrThrow({ where: { id: retryRun.id } });
    if (r.status === "complete") break;
    assert.notEqual(r.status, "error");
    await db.qARun.update({
      where: { id: retryRun.id },
      data: { notBefore: null },
    });
    await executeCatalogCoverage(retryRun.id, shop, async () => admin);
  }
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: retryRun.id } })).status,
    "complete",
  );
  await disableShop(shop);
  await assert.rejects(
    typesenseRequest(`/collections/${indexName(shop, run.id)}`),
  );
  await assert.rejects(
    readSearchableCatalog(
      admin,
      shop,
      new URLSearchParams({ q: "refrigerator" }),
    ),
    /installed/,
  );
});
