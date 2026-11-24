import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const dir = mkdtempSync(join(tmpdir(), "search-"));
writeFileSync(join(dir, "search.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "search.db");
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
const { searchDocumentPages } = await import("../app/services/documents/search.server");

after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

test("searchDocumentPages returns empty array when document has no pages", async () => {
  const result = await searchDocumentPages("shop1.myshopify.com", "non-existent-doc", "warranty");
  assert.deepEqual(result, []);
});

test("searchDocumentPages scores pages and boosts selected SKU", async () => {
  const shop = `test-search-${Date.now()}.myshopify.com`;
  const docId = `doc-${Date.now()}`;

  // Create document in db
  await db.qADocument.create({
    data: {
      id: docId,
      shop,
      fileName: "restaurant-specs.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("mock"),
      sha256: "mockhash",
      status: "ready",
      expiresAt: new Date(Date.now() + 86400000),
    },
  });

  // Create 3 pages:
  // Page 1: Refrigerator and Freezer specs (CP-24B, 115V)
  // Page 2: Gas Fryer specs (GF-40, 120,000 BTU)
  // Page 3: Warranty and Return Policy (30-day returns, restocking fee)
  await db.qADocumentPage.createMany({
    data: [
      {
        documentId: docId,
        shop,
        page: 1,
        text: "Commercial Refrigerator Model CP-24B. Operates on 115V 60Hz single phase electricity. NEMA 5-15P plug included.",
        readable: true,
      },
      {
        documentId: docId,
        shop,
        page: 2,
        text: "Commercial Floor Fryer Model GF-40. Natural gas connection 120,000 BTU per hour. Requires 6 inch rear clearance.",
        readable: true,
      },
      {
        documentId: docId,
        shop,
        page: 3,
        text: "Standard Supplier Return Policy: Returns accepted within 30 days of delivery. Customer pays return shipping and 20% restocking fee.",
        readable: true,
      },
    ],
  });

  // Create extracted fact for CP-24B on page 1
  await db.qADocumentFact.create({
    data: {
      documentId: docId,
      shop,
      sku: "CP-24B",
      field: "voltage",
      value: "115",
      unit: "V",
      page: 1,
      quote: "Operates on 115V 60Hz",
    },
  });

  // Test 1: Policy question retrieves page 3 first
  const policyResults = await searchDocumentPages(shop, docId, "Who pays return shipping and restocking fee?");
  assert.ok(policyResults.length > 0);
  assert.equal(policyResults[0].page, 3, "Page 3 (return policy) should be ranked highest");

  // Test 2: Gas/BTU question retrieves page 2 first
  const fryerResults = await searchDocumentPages(shop, docId, "How many BTU does the fryer require?");
  assert.ok(fryerResults.length > 0);
  assert.equal(fryerResults[0].page, 2, "Page 2 (fryer) should be ranked highest");

  // Test 3: SKU boost for CP-24B prioritizes page 1
  const skuResults = await searchDocumentPages(shop, docId, "What are the electrical requirements?", {
    sku: "CP-24B",
  });
  assert.ok(skuResults.length > 0);
  assert.equal(skuResults[0].page, 1, "Page 1 should be boosted for SKU CP-24B");

  // Test 4: Shop isolation - querying under a different shop returns empty
  const isolatedResults = await searchDocumentPages("other-shop.myshopify.com", docId, "returns");
  assert.deepEqual(isolatedResults, [], "Cross-shop query must return empty");

  // Cleanup
  await db.qADocument.delete({ where: { id: docId } });
});
