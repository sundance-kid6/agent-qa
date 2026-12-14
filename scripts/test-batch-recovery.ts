/**
 * scripts/test-batch-recovery.ts
 *
 * Reproducible verification script for PR #10 (feat/catalog-batch-recovery).
 *
 * Verifies that:
 *  1. A catalog scan checkpoints products after every batch.
 *  2. If interrupted mid-scan, it saves progress to discoveryJson and marks status = "error".
 *  3. Resuming the scan picks up at the saved pagination cursor without re-reading or duplicating products.
 *  4. Total products scanned, cursor advancement, and review creation are all verified.
 *
 * Usage:
 *  npx tsx scripts/test-batch-recovery.ts
 */

import assert from "node:assert/strict";
import db from "../app/db.server.js";
import { queueRun } from "../app/services/qa/store.server.js";
import { executeRun } from "../app/services/qa/runner.server.js";
import { CATALOG_REVIEW_TRIGGER } from "../app/services/catalog-review/contract.js";
import { loadReview } from "../app/services/catalog-review/store.server.js";

const testShop = "batch-recovery-test.myshopify.com";

// Sample product generator
function mockProductNode(id: string, title: string) {
  return {
    id: `gid://shopify/Product/${id}`,
    title,
    description: "Commercial Reach-In Refrigerator: 115V, 1 phase, R-290.",
    updatedAt: "2026-11-10T12:00:00Z",
    voltage: null,
    phase: null,
    btu: null,
    amperage: null,
    wattage: null,
    variants: {
      nodes: [
        {
          id: `gid://shopify/ProductVariant/${id}1`,
          title: "Default Title",
          selectedOptions: [],
          voltage: null,
          phase: null,
          btu: null,
          amperage: null,
          wattage: null,
        },
      ],
      pageInfo: { hasNextPage: false },
    },
  };
}

async function runTest() {
  console.log("=== Testing Catalog Batch Recovery (PR #10) ===");

  // Ensure test settings exist in the database
  await db.qASettings.upsert({
    where: { shop: testShop },
    create: {
      shop: testShop,
      installed: true,
      activeRunId: null,
    },
    update: {
      installed: true,
      activeRunId: null,
    },
  });

  // 1. Queue a fresh catalog review run
  console.log("1. Queueing new catalog review run...");
  const job = await queueRun(testShop, CATALOG_REVIEW_TRIGGER);
  console.log(`   Job queued with ID: ${job.id}`);

  const pageQueries: (string | null | undefined)[] = [];
  let shouldFailOnSecondPage = true;

  // Mock Shopify Admin GraphQL client that pages through catalog
  const adminFor = async () => ({
    graphql: async (
      query: string,
      options?: { variables: Record<string, unknown> },
    ) => {
      const after = options?.variables.after as string | undefined;
      pageQueries.push(after ?? null);

      // Page 1: Products 1 to 5 -> returns cursor "cursor-page-1", hasNextPage: true
      if (!after) {
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: testShop },
              products: {
                nodes: [
                  mockProductNode("1", "Commercial Refrigerator 1 Door"),
                  mockProductNode("2", "Commercial Refrigerator 2 Door"),
                ],
                pageInfo: {
                  hasNextPage: true,
                  endCursor: "cursor-page-1",
                },
              },
            },
            extensions: {
              cost: {
                requestedQueryCost: 50,
                actualQueryCost: 32,
                throttleStatus: { currentlyAvailable: 968, restoreRate: 100, maximumAvailable: 1000 },
              },
            },
          }),
        };
      }

      // Page 2: Trigger forced failure if configured
      if (after === "cursor-page-1" && shouldFailOnSecondPage) {
        console.log("   [Simulation] Triggering intentional network interruption on Page 2!");
        throw new Error("Simulated network timeout / process interruption");
      }

      // Page 2 (when resuming): Products 3 & 4 -> returns endCursor "cursor-page-2", hasNextPage: false
      if (after === "cursor-page-1") {
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: testShop },
              products: {
                nodes: [
                  mockProductNode("3", "Undercounter Freezer"),
                  mockProductNode("4", "Sandwich Prep Table"),
                ],
                pageInfo: {
                  hasNextPage: false,
                  endCursor: "cursor-page-2",
                },
              },
            },
            extensions: {
              cost: {
                requestedQueryCost: 50,
                actualQueryCost: 32,
                throttleStatus: { currentlyAvailable: 980, restoreRate: 100, maximumAvailable: 1000 },
              },
            },
          }),
        };
      }

      throw new Error(`Unexpected cursor: ${after}`);
    },
  });

  // 2. Execute first run (should fail on page 2)
  console.log("2. Running initial scan (expecting failure on page 2)...");
  await executeRun(job.id, { adminFor });

  const interruptedRun = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(interruptedRun.status, "error", "Status should be 'error' after interruption");
  assert.ok(interruptedRun.discoveryJson, "Checkpoint discoveryJson must exist");

  const checkpoint = JSON.parse(interruptedRun.discoveryJson);
  console.log(`   Checkpoint saved successfully:`);
  console.log(`   - Products in checkpoint: ${checkpoint.products.length} (Expected: 2)`);
  console.log(`   - Saved resume cursor: "${checkpoint.after}"`);
  assert.equal(checkpoint.products.length, 2);
  assert.equal(checkpoint.after, "cursor-page-1");

  // 3. Resume the scan using the same run ID
  console.log("3. Resuming scan from saved checkpoint...");
  shouldFailOnSecondPage = false;

  const resumedJob = await queueRun(testShop, CATALOG_REVIEW_TRIGGER, job.id);
  assert.equal(resumedJob.id, job.id, "Resumed job should reuse the same run ID");

  await executeRun(job.id, { adminFor });

  // 4. Verify completion
  console.log("4. Verifying completed run...");
  const completedRun = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(completedRun.status, "complete", "Status should be 'complete'");
  assert.equal(completedRun.discoveryJson, null, "discoveryJson should be cleared after completion");

  const summary = JSON.parse(completedRun.summaryJson!);
  console.log(`   - Total products scanned reported: ${summary.productsScanned}`);
  assert.equal(summary.productsScanned, 4, "Should report exactly 4 products scanned");

  // Verify created review run and product uniqueness
  const review = await loadReview(testShop, summary.reviewId);
  assert.ok(review, "Review record must exist");

  const savedProducts: { id: string; title: string }[] = JSON.parse(review.sourcesJson);
  const ids = savedProducts.map((p) => p.id);
  const uniqueIds = new Set(ids);

  console.log(`   - Products in created review run: ${savedProducts.length}`);
  console.log(`   - Unique product IDs: ${uniqueIds.size}`);
  assert.equal(ids.length, 4);
  assert.equal(uniqueIds.size, 4, "No duplicate products should exist!");

  console.log("   - Product IDs:", ids);
  console.log("   - Cursors requested in order:", pageQueries);

  console.log("\n✅ ALL CHECKS PASSED: Catalog scan resumed cleanly without skipping or duplicating products!");
}

runTest()
  .catch((err) => {
    console.error("\n❌ TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
