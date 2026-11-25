import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const uri = process.env.DATABASE_URL ?? "";
if (
  !uri.startsWith("mongodb://127.0.0.1:") ||
  !new URL(uri).pathname.includes("test")
)
  throw Error("Use an isolated localhost MongoDB test database.");
const { default: db } = await import("../app/db.server");
const { queueRun } = await import("../app/services/qa/store.server");
const { executeCatalogCoverage } =
  await import("../app/services/catalog-coverage/worker.server");
const { CATALOG_COVERAGE_TRIGGER } =
  await import("../app/services/catalog-coverage/contract");
const shop = `coverage-${randomUUID()}.myshopify.com`;
const run = await queueRun(shop, CATALOG_COVERAGE_TRIGGER);
let requests = 0,
  chunks = 0,
  maxCheckpointBytes = 0;
const admin = {
  graphql: async (
    _query: string,
    opts?: { variables: Record<string, any> },
  ) => {
    requests++;
    const first = opts!.variables.first,
      after = Number(opts!.variables.after ?? 0),
      end = Math.min(after + first, 10000);
    const nodes = Array.from({ length: end - after }, (_, i) => {
      const n = after + i;
      return {
        id: `gid://shopify/Product/${n}`,
        title: `Synthetic product ${n}`,
        description: "Test",
        vendor: "Synthetic",
        category: { name: "Test" },
        variants: {
          nodes: [{ id: `v-${n}`, sku: `QA-${n}`, barcode: null }],
          pageInfo: { hasNextPage: false, endCursor: `v-${n}` },
        },
      };
    });
    return {
      ok: true,
      json: async () => ({
        data: {
          shop: { myshopifyDomain: shop },
          products: {
            nodes,
            pageInfo: { hasNextPage: end < 10000, endCursor: String(end) },
          },
        },
      }),
    };
  },
};
const start = performance.now();
try {
  for (let i = 0; i < 1000; i++) {
    await db.qARun.update({ where: { id: run.id }, data: { notBefore: null } });
    await executeCatalogCoverage(run.id, shop, async () => admin);
    chunks++;
    const saved = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
    maxCheckpointBytes = Math.max(
      maxCheckpointBytes,
      Buffer.byteLength(saved.discoveryJson ?? ""),
    );
    if (saved.status === "error") throw Error(saved.error ?? "Coverage failed");
    if (saved.status === "complete") {
      const summary = JSON.parse(saved.summaryJson!);
      assert.equal(summary.productsScanned, 10000);
      assert.equal(summary.variantsScanned, 10000);
      assert.equal(
        await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
        10000,
      );
      const report = {
        environment:
          "Local MongoDB; mocked Shopify pages; no network/AI latency or throttle waiting",
        ...summary,
        requests,
        chunks,
        maxBetweenChunkCheckpointBytes: maxCheckpointBytes,
        elapsedMs: Math.round(performance.now() - start),
      };
      await writeFile(
        "/tmp/agentready-scale-fixtures/catalog-coverage-benchmark.json",
        JSON.stringify(report, null, 2),
      );
      console.log(JSON.stringify(report, null, 2));
      break;
    }
    if (i === 999) throw Error("Unbounded coverage work");
  }
} finally {
  await db.qARun.deleteMany({ where: { shop } });
  await db.qASettings.deleteMany({ where: { shop } });
  await db.$disconnect();
}
