import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
const directory = mkdtempSync(join(tmpdir(), "catalog-coverage-"));
writeFileSync(join(directory, "test.db"), "");
process.env.DATABASE_URL = "file:" + join(directory, "test.db");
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
const { default: db } = await import("../app/db.server");
const { queueRun, readDashboard } =
  await import("../app/services/qa/store.server");
const { executeCatalogCoverage } =
  await import("../app/services/catalog-coverage/worker.server");
const { CATALOG_COVERAGE_TRIGGER } =
  await import("../app/services/catalog-coverage/contract");
function reader(
  shop: string,
  count: number,
  options: {
    repeatPage?: boolean;
    wrongShop?: boolean;
    throttle?: boolean;
    moreVariants?: boolean;
  } = {},
) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    graphql: async (
      query: string,
      opts?: { variables: Record<string, any> },
    ) => {
      calls++;
      const v = opts!.variables;
      if (options.throttle)
        return { ok: false, status: 429, json: async () => ({}) };
      const domain = options.wrongShop ? "other.myshopify.com" : shop;
      if (query.includes("CoverageVariants")) {
        assert.equal(v.id, "gid://shopify/Product/0");
        assert.equal(v.after, "v-10");
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: domain },
              product: {
                id: v.id,
                variants: {
                  nodes: [{ id: "v-11", sku: null, barcode: "barcode" }],
                  pageInfo: { hasNextPage: false, endCursor: "v-11" },
                },
              },
            },
          }),
        };
      }
      assert.match(query, /FullCatalogCoverage/);
      assert.equal(v.first, 25);
      const offset = options.repeatPage ? 0 : Number(v.after ?? 0);
      const end = Math.min(offset + v.first, count);
      const nodes = Array.from({ length: end - offset }, (_, i) => {
        const n = offset + i;
        return {
          id: `gid://shopify/Product/${n}`,
          title: `Test product ${n}`,
          description: "Synthetic",
          vendor: "Test",
          category: { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Test category", fullName: "Equipment > Test category" },
          variants: {
            nodes: Array.from(
              { length: options.moreVariants && n === 0 ? 10 : 1 },
              (_, j) => ({
                id: `v-${n}-${j}`,
                sku: `S-${n}-${j}`,
                barcode: "test-barcode",
              }),
            ),
            pageInfo: {
              hasNextPage: !!options.moreVariants && n === 0,
              endCursor: options.moreVariants && n === 0 ? "v-10" : `v-${n}`,
            },
          },
        };
      });
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: domain },
            products: {
              nodes,
              pageInfo: { hasNextPage: end < count, endCursor: String(end) },
            },
          },
        }),
      };
    },
  };
}
async function finish(
  id: string,
  shop: string,
  admin: ReturnType<typeof reader>,
) {
  for (let i = 0; i < 100; i++) {
    const r = await db.qARun.findUniqueOrThrow({ where: { id } });
    if (["complete", "error"].includes(r.status)) return r;
    await db.qARun.update({ where: { id }, data: { notBefore: null } });
    await executeCatalogCoverage(id, shop, async () => admin);
  }
  throw Error("Coverage job did not finish in bounded chunks");
}
after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});
test("full coverage traverses more than 50 products and later variant pages without AI calls", async () => {
  const shop = "all-products.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const admin = reader(shop, 120, { moreVariants: true });
  const saved = await finish(run.id, shop, admin);
  assert.equal(saved.status, "complete");
  const summary = JSON.parse(saved.summaryJson!);
  assert.equal(summary.productsScanned, 120);
  assert.equal(summary.variantsScanned, 130);
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    120,
  );
  const first = await db.qACatalogCoverageResult.findUniqueOrThrow({
    where: {
      runId_productId: { runId: run.id, productId: "gid://shopify/Product/0" },
    },
  });
  assert.equal(first.variants, 11);
  assert.match(first.issuesJson, /sku/);
  assert.equal(
    (await db.qASettings.findUniqueOrThrow({ where: { shop } })).activeRunId,
    null,
  );
  assert.equal(
    (await readDashboard(shop)).runs.length,
    0,
    "coverage must not appear as a policy test",
  );
  await db.qARun.delete({ where: { id: run.id } });
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    0,
  );
});
test("a repeated page pauses safely; resume keeps saved rows and completes without duplicates", async () => {
  const shop = "resume-coverage.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const paused = await finish(
    run.id,
    shop,
    reader(shop, 60, { repeatPage: true }),
  );
  assert.equal(paused.status, "error");
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    25,
  );
  await assert.rejects(
    queueRun("outsider.myshopify.com", CATALOG_COVERAGE_TRIGGER, run.id),
  );
  await queueRun(shop, CATALOG_COVERAGE_TRIGGER, run.id);
  const complete = await finish(run.id, shop, reader(shop, 60));
  assert.equal(complete.status, "complete");
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    60,
  );
});
test("throttled reads yield with a saved checkpoint and never become scored results", async () => {
  const shop = "throttle-coverage.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(run.id, shop, async () =>
    reader(shop, 1, { throttle: true }),
  );
  const queued = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(queued.status, "queued");
  assert.equal(queued.retryCount, 1);
  assert.ok(queued.notBefore);
  assert.ok(queued.discoveryJson);
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    0,
  );
  const complete = await finish(run.id, shop, reader(shop, 1));
  assert.equal(complete.status, "complete");
});
test("another store response is rejected before persisting product results", async () => {
  const shop = "isolated-coverage.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const saved = await finish(
    run.id,
    shop,
    reader(shop, 10, { wrongShop: true }),
  );
  assert.equal(saved.status, "error");
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    0,
  );
});
test("an interrupted store connection can resume even before the first product page", async () => {
  const shop = "connection-coverage.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  await executeCatalogCoverage(run.id, shop, async () => {
    throw Error("Offline session unavailable");
  });
  const failed = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(failed.status, "error");
  assert.ok(failed.discoveryJson);
  await queueRun(shop, CATALOG_COVERAGE_TRIGGER, run.id);
  assert.equal(
    (await finish(run.id, shop, reader(shop, 3))).status,
    "complete",
  );
});
test("a stopped run cannot recreate results after its store slot is released", async () => {
  const shop = "stop-coverage.myshopify.com";
  const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const source = reader(shop, 5);
  await executeCatalogCoverage(run.id, shop, async () => ({
    graphql: async (
      query: string,
      options?: { variables: Record<string, any> },
    ) => {
      const response = await source.graphql(query, options);
      await db.qARun.update({
        where: { id: run.id },
        data: { status: "error", leaseToken: null },
      });
      await db.qASettings.update({
        where: { shop },
        data: { activeRunId: null },
      });
      return response;
    },
  }));
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    0,
  );
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status,
    "error",
  );
});

test("category directory uses the latest complete check for this store and supports hierarchy search", async () => {
 const {readCatalogCategories}=await import('../app/services/catalog-categories.server');
 const shop='category-directory.myshopify.com';
 assert.deepEqual((await readCatalogCategories(shop)).tree,[]);
 const run=await queueRun(shop,CATALOG_COVERAGE_TRIGGER);
 await executeCatalogCoverage(run.id,shop,async()=>reader(shop,3));
 const directory=await readCatalogCategories(shop);
 assert.equal(directory.tree[0].label,'Equipment');
 assert.equal(directory.tree[0].count,3);
 assert.equal(directory.tree[0].children[0].direct[0].id,'gid://shopify/TaxonomyCategory/aa-1');
 assert.equal((await readCatalogCategories(shop,'test')).tree[0].count,3);
 assert.deepEqual((await readCatalogCategories(shop,'missing')).tree,[]);
 assert.deepEqual((await readCatalogCategories('unrelated.myshopify.com')).tree,[]);
 await db.qARun.update({where:{id:run.id},data:{summaryJson:'{}'}});
 assert.deepEqual((await readCatalogCategories(shop)).tree,[], 'legacy scans must be refreshed before claiming category coverage');
});
