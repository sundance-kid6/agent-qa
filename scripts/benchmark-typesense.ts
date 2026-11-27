import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import {
  ensureSearchIndex,
  indexRecords,
  importSearchRecords,
  searchProductIds,
  purgeSearchIndexes,
} from "../app/services/catalog-search/typesense.server";
if (process.env.TYPESENSE_URL !== "http://127.0.0.1:18108")
  throw Error(
    "Use isolated localhost Typesense on port 18108 for this synthetic benchmark.",
  );
const shop = `benchmark-${randomUUID()}.myshopify.com`,
  run = randomUUID();
const times: number[] = [];
const start = performance.now();
try {
  await ensureSearchIndex(shop, run);
  for (let offset = 0; offset < 10000; offset += 100) {
    const records = Array.from({ length: 100 }, (_, i) => {
      const n = offset + i + 1;
      return indexRecords(
        {
          id: `gid://shopify/Product/${n}`,
          title: `Commercial Refrigerator QA-${String(n).padStart(5, "0")}`,
          vendor: n % 2 ? "Apex" : "Beacon",
          productType: "Refrigerators",
        },
        [{ id: `v-${n}`, sku: `EXACT-${String(n).padStart(5, "0")}` }],
        true,
      );
    }).flat();
    await importSearchRecords(shop, run, records);
  }
  const ingestionMs = performance.now() - start;
  for (let i = 0; i < 100; i++) {
    const n = i === 99 ? 10000 : i * 97 + 1;
    const begin = performance.now();
    const found = await searchProductIds(
      shop,
      run,
      new URLSearchParams({
        q: `refrgerator QA-${String(n).padStart(5, "0")}`,
      }),
    );
    times.push(performance.now() - begin);
    assert.deepEqual(found.ids, [`gid://shopify/Product/${n}`]);
  }
  assert.deepEqual(
    (
      await searchProductIds(
        shop,
        run,
        new URLSearchParams({ q: "EXACT-10001" }),
      )
    ).ids,
    [],
  );
  times.sort((a, b) => a - b);
  const report = {
    environment:
      "Isolated localhost Typesense 30.2; synthetic data; no Shopify or AI latency",
    products: 10000,
    indexRecords: 20000,
    queries: 100,
    ingestionMs: Math.round(ingestionMs),
    retrievalP50Ms: +times[49].toFixed(2),
    retrievalP95Ms: +times[94].toFixed(2),
    allExactProductMatches: true,
  };
  await writeFile(
    process.argv[2] ?? "/tmp/agentready-typesense-benchmark.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await purgeSearchIndexes(shop);
}
