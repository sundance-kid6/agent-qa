import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const dir = mkdtempSync(join(tmpdir(), "catalog-resilience-"));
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

const API_KEY = "local-resilience-test-key";
const MOCK_ORIGIN = "http://127.0.0.1:18108";
const collections = new Map<string, Map<string, Record<string, string>>>();
let outage = false;

const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (!urlStr.startsWith(MOCK_ORIGIN)) {
    return originalFetch(input, init);
  }
  if (outage) {
    return new Response(JSON.stringify({ message: "Service unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
  const headers = new Headers(init?.headers);
  if (headers.get("x-typesense-api-key") !== API_KEY) {
    return new Response(JSON.stringify({ message: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const url = new URL(urlStr);
  const path = url.pathname;
  const method = (init?.method ?? "GET").toUpperCase();
  const bodyText = typeof init?.body === "string" ? init.body : "";

  if (method === "GET" && path === "/collections") {
    return new Response(
      JSON.stringify([...collections.keys()].map((name) => ({ name }))),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (method === "POST" && path === "/collections") {
    const body = JSON.parse(bodyText) as { name: string };
    if (collections.has(body.name)) {
      return new Response(JSON.stringify({ message: "Exists" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    }
    collections.set(body.name, new Map());
    return new Response(JSON.stringify({ name: body.name }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }
  const importMatch = path.match(/^\/collections\/([^/]+)\/documents\/import$/);
  if (method === "POST" && importMatch) {
    const name = decodeURIComponent(importMatch[1]);
    const store = collections.get(name);
    if (!store) {
      return new Response(JSON.stringify({ message: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    const lines = bodyText.trim().split("\n").filter(Boolean);
    const out = lines.map((line) => {
      const doc = JSON.parse(line) as Record<string, string>;
      store.set(doc.id, doc);
      return JSON.stringify({ success: true });
    });
    return new Response(out.join("\n"), {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  const searchMatch = path.match(/^\/collections\/([^/]+)\/documents\/search$/);
  if (method === "GET" && searchMatch) {
    const name = decodeURIComponent(searchMatch[1]);
    const store = collections.get(name);
    if (!store) {
      return new Response(JSON.stringify({ message: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    const q = (url.searchParams.get("q") ?? "*").trim().toLowerCase();
    const page = Number(url.searchParams.get("page") ?? "1");
    const perPage = Number(url.searchParams.get("per_page") ?? "25");
    const grouped = new Map<string, Record<string, string>>();
    for (const doc of store.values()) {
      const haystack = [
        doc.title,
        doc.sku,
        doc.variant_title,
        doc.vendor,
        doc.product_type,
        doc.category_path,
      ]
        .join(" ")
        .toLowerCase();
      if (q === "*" || haystack.includes(q)) {
        if (!grouped.has(doc.product_id)) grouped.set(doc.product_id, doc);
      }
    }
    const all = [...grouped.values()].sort((a, b) =>
      a.product_id.localeCompare(b.product_id),
    );
    const start = (page - 1) * perPage;
    const slice = all.slice(start, start + perPage);
    return new Response(
      JSON.stringify({
        found: all.length,
        grouped_hits: slice.map((doc) => ({
          hits: [
            {
              document: {
                product_id: doc.product_id,
                title: doc.title,
                vendor: doc.vendor,
              },
            },
          ],
        })),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  const deleteMatch = path.match(/^\/collections\/([^/]+)$/);
  if (method === "DELETE" && deleteMatch) {
    const name = decodeURIComponent(deleteMatch[1]);
    if (!collections.has(name)) {
      return new Response(JSON.stringify({ message: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    collections.delete(name);
    return new Response(JSON.stringify({ name }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(null, { status: 404 });
}) as typeof fetch;

const prevUrl = process.env.TYPESENSE_URL;
const prevKey = process.env.TYPESENSE_API_KEY;
process.env.TYPESENSE_URL = MOCK_ORIGIN;
process.env.TYPESENSE_API_KEY = API_KEY;

const { default: db } = await import("../app/db.server");
const { queueRun, recordQaChangeWebhook, disableShop } =
  await import("../app/services/qa/store.server");
const { executeCatalogCoverage } =
  await import("../app/services/catalog-coverage/worker.server");
const { readSearchableCatalog, readSearchSuggestions } =
  await import("../app/services/catalog-search/reader.server");
const { indexName } =
  await import("../app/services/catalog-search/typesense.server");
const { CATALOG_COVERAGE_TRIGGER } =
  await import("../app/services/catalog-coverage/contract");

function makeAdmin(shop: string, prefix: string, count = 3) {
  const products = Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `gid://shopify/Product/${prefix === "A" ? 100 : 200}${n}`,
      title: `${prefix} Commercial Prep ${n}`,
      handle: `${prefix.toLowerCase()}-prep-${n}`,
      status: "DRAFT",
      description: `Synthetic ${prefix} item ${n}`,
      vendor: `Vendor${prefix}`,
      productType: "Prep Tables",
      category: {
        id: "gid://shopify/TaxonomyCategory/aa-1",
        name: "Prep Tables",
        fullName: "Equipment > Prep Tables",
      },
      featuredImage: null,
      variants: {
        nodes: [
          {
            id: `v-${prefix}-${n}`,
            title: "Standard",
            sku: `SKU-${prefix}-${n}`,
            barcode: "00012345678905",
            price: "999.00",
          },
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    };
  });
  return {
    graphql: async (query: string) => {
      if (query.includes("TypesenseProductDetails")) {
        const ids = JSON.parse(query.match(/nodes\(ids:(\[.*?\])\)/)![1]) as string[];
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { currencyCode: "USD" },
              nodes: ids.map(
                (id) => products.find((p) => p.id === id) ?? null,
              ),
            },
          }),
        };
      }
      if (query.includes("Dev2Catalog")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { currencyCode: "USD" },
              products: {
                nodes: products,
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            products: {
              nodes: products,
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        }),
      };
    },
  };
}

after(async () => {
  globalThis.fetch = originalFetch;
  if (prevUrl === undefined) delete process.env.TYPESENSE_URL;
  else process.env.TYPESENSE_URL = prevUrl;
  if (prevKey === undefined) delete process.env.TYPESENSE_API_KEY;
  else process.env.TYPESENSE_API_KEY = prevKey;
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

test("product-update webhooks mark search stale and fresh scan restores Typesense", async () => {
  const shopA = "sync-a.myshopify.com";
  const adminA = makeAdmin(shopA, "A", 3);
  const run1 = await queueRun(shopA, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(run1.id, shopA, async () => adminA);
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: run1.id } })).status,
    "complete",
  );
  await db.qARun.update({
    where: { id: run1.id },
    data: { createdAt: new Date(Date.now() - 10_000) },
  });
  await db.qASettings.update({
    where: { shop: shopA },
    data: { scheduleEnabled: true, nextRunAt: null },
  });

  const initial = await readSearchableCatalog(
    adminA,
    shopA,
    new URLSearchParams({ q: "Prep" }),
  );
  assert.equal(initial.searchProvider, "typesense");
  const initialSug = await readSearchSuggestions(
    adminA,
    shopA,
    new URLSearchParams({ q: "SKU-A-1" }),
  );
  assert.equal(initialSug[0].id, "gid://shopify/Product/1001");

  // Non-product webhook advances schedule without marking search stale.
  await recordQaChangeWebhook(shopA, "SHOP_UPDATE", new Date(Date.now() - 5000));
  const afterNonProduct = await readSearchableCatalog(
    adminA,
    shopA,
    new URLSearchParams({ q: "Prep" }),
  );
  assert.equal(afterNonProduct.searchProvider, "typesense");
  const settingsAfterNonProduct = await db.qASettings.findUniqueOrThrow({
    where: { shop: shopA },
  });
  assert.ok(settingsAfterNonProduct.nextRunAt);
  assert.equal(settingsAfterNonProduct.catalogChangedAt, null);

  // Each product-change topic marks the index stale and falls back to Shopify.
  for (const topic of [
    "PRODUCTS_CREATE",
    "PRODUCTS_UPDATE",
    "PRODUCTS_DELETE",
  ]) {
    await recordQaChangeWebhook(shopA, topic, new Date(Date.now() - 2000));
    const stale = await readSearchableCatalog(
      adminA,
      shopA,
      new URLSearchParams({ q: "Prep" }),
    );
    assert.equal(stale.searchProvider, "shopify");
    assert.match(stale.searchNotice, /Catalog changed/);
    const fallbackSug = await readSearchSuggestions(
      adminA,
      shopA,
      new URLSearchParams({ q: "Prep" }),
    );
    assert.equal(fallbackSug.length, 3);
  }

  // Re-running a full-catalog check restores Typesense and prunes the old snapshot.
  const run2 = await queueRun(shopA, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(run2.id, shopA, async () => adminA);
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: run2.id } })).status,
    "complete",
  );
  assert.equal(collections.has(indexName(shopA, run1.id)), false);
  assert.equal(collections.has(indexName(shopA, run2.id)), true);
  const restored = await readSearchableCatalog(
    adminA,
    shopA,
    new URLSearchParams({ q: "Prep" }),
  );
  assert.equal(restored.searchProvider, "typesense");

  // Uninstalled shop webhook is a no-op.
  await recordQaChangeWebhook("uninstalled-shop.myshopify.com", "PRODUCTS_UPDATE");
  assert.equal(
    await db.qASettings.findUnique({
      where: { shop: "uninstalled-shop.myshopify.com" },
    }),
    null,
  );
});

test("outage falls back cleanly and recovers without losing previous or paused index state", async () => {
  const shop = "outage-test.myshopify.com";
  const admin = makeAdmin(shop, "A", 3);
  const run1 = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(run1.id, shop, async () => admin);
  const col1 = indexName(shop, run1.id);
  assert.equal(collections.has(col1), true);

  outage = true;
  let rebuildId = "";
  try {
    const degraded = await readSearchableCatalog(
      admin,
      shop,
      new URLSearchParams({ q: "Prep", after: `ts:${run1.id}:2` }),
    );
    assert.equal(degraded.searchProvider, "shopify");
    assert.match(degraded.searchNotice, /temporarily unavailable/);
    const sug = await readSearchSuggestions(
      admin,
      shop,
      new URLSearchParams({ q: "Prep" }),
    );
    assert.equal(sug.length, 3);

    const rebuild = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
    rebuildId = rebuild.id;
    await executeCatalogCoverage(rebuild.id, shop, async () => admin);
    const paused = await db.qARun.findUniqueOrThrow({
      where: { id: rebuild.id },
    });
    assert.equal(paused.status, "error");
    assert.ok(paused.discoveryJson);
    assert.equal(collections.has(col1), true);
  } finally {
    outage = false;
  }

  // Immediate recovery to previous completed index without needing a rebuild.
  const recovered = await readSearchableCatalog(
    admin,
    shop,
    new URLSearchParams({ q: "Prep" }),
  );
  assert.equal(recovered.searchProvider, "typesense");

  // Resume paused rebuild and confirm completion.
  await queueRun(shop, CATALOG_COVERAGE_TRIGGER, rebuildId);
  await executeCatalogCoverage(rebuildId, shop, async () => admin);
  const finished = await db.qARun.findUniqueOrThrow({
    where: { id: rebuildId },
  });
  assert.equal(finished.status, "complete");
  assert.equal(collections.has(indexName(shop, rebuildId)), true);
});

test("multi-store indexing, webhook invalidation, and uninstall cleanup remain strictly isolated", async () => {
  const shopA = "multi-a.myshopify.com";
  const shopB = "multi-b.myshopify.com";
  const adminA = makeAdmin(shopA, "A", 2);
  const adminB = makeAdmin(shopB, "B", 2);

  const runA = await queueRun(shopA, CATALOG_COVERAGE_TRIGGER);
  const runB = await queueRun(shopB, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(runA.id, shopA, async () => adminA);
  await executeCatalogCoverage(runB.id, shopB, async () => adminB);

  const colA = indexName(shopA, runA.id);
  const colB = indexName(shopB, runB.id);
  assert.notEqual(colA, colB);
  assert.equal(collections.has(colA), true);
  assert.equal(collections.has(colB), true);

  const resA = await readSearchableCatalog(
    adminA,
    shopA,
    new URLSearchParams({ q: "VendorB" }),
  );
  assert.equal(resA.searchProvider, "typesense");
  assert.equal(resA.nodes.length, 0);

  const resB = await readSearchableCatalog(
    adminB,
    shopB,
    new URLSearchParams({ q: "SKU-B-2" }),
  );
  assert.equal(resB.searchProvider, "typesense");
  assert.deepEqual(
    resB.nodes.map((n) => n.id),
    ["gid://shopify/Product/2002"],
  );

  // Editing a product on shopA only marks shopA stale; shopB stays on Typesense.
  await db.qARun.update({
    where: { id: runA.id },
    data: { createdAt: new Date(Date.now() - 10_000) },
  });
  await recordQaChangeWebhook(shopA, "PRODUCTS_DELETE", new Date(Date.now() - 2000));
  assert.equal(
    (
      await readSearchableCatalog(
        adminA,
        shopA,
        new URLSearchParams({ q: "Prep" }),
      )
    ).searchProvider,
    "shopify",
  );
  assert.equal(
    (
      await readSearchableCatalog(
        adminB,
        shopB,
        new URLSearchParams({ q: "Prep" }),
      )
    ).searchProvider,
    "typesense",
  );

  // Disabling/uninstalling shopA purges shopA's Typesense collections without affecting shopB.
  await disableShop(shopA);
  assert.equal(collections.has(colA), false);
  assert.equal(collections.has(colB), true);
  await assert.rejects(
    readSearchableCatalog(adminA, shopA, new URLSearchParams({ q: "Prep" })),
    /installed/,
  );
  assert.equal(
    (
      await readSearchableCatalog(
        adminB,
        shopB,
        new URLSearchParams({ q: "Prep" }),
      )
    ).searchProvider,
    "typesense",
  );
});
