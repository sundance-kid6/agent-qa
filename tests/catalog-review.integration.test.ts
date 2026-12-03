import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "catalog-review-"));
writeFileSync(join(dir, "review.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "review.db");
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
const {
  createReview,
  loadReview,
  reviewProposal,
  bulkApprove,
  addMerchantFact,
} = await import("../app/services/catalog-review/store.server");
const { disableShop } = await import("../app/services/qa/store.server");
const shop = "review.myshopify.com";
let description = "Electrical: 208V, 3 phase. 30,000 BTU/hr.";
let mutations = 0;
const node = () => ({
  id: "p1",
  title: "Range",
  description,
  updatedAt: "2026-11-06",
  voltage: null,
  phase: null,
  btu: null,
  variants: {
    nodes: [
      {
        id: "v1",
        title: "Default",
        selectedOptions: [],
        voltage: null,
        phase: null,
        btu: null,
      },
    ],
    pageInfo: { hasNextPage: false },
  },
});
const admin = {
  graphql: async (query: string) => {
    if (query.includes("mutation")) mutations++;
    const payload = query.includes("ReviewProducts(")
      ? { nodes: [node()] }
      : { products: { nodes: [node()], pageInfo: { hasNextPage: false } } };
    return {
      ok: true,
      json: async () => ({
        data: { shop: { myshopifyDomain: shop }, ...payload },
      }),
    };
  },
};
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
test("suggestions persist and tenant isolation applies to every review operation", async () => {
  const run = await createReview(shop, admin);
  let loaded = await loadReview(shop, run.id);
  assert.equal(loaded?.proposals.length, 3);
  assert.equal(await loadReview("other.myshopify.com", run.id), null);
  const proposal = loaded!.proposals[0];
  await assert.rejects(
    () =>
      reviewProposal("other.myshopify.com", proposal.id, 0, "approve", admin),
    /not found/,
  );
  await assert.rejects(
    () => bulkApprove("other.myshopify.com", run.id, admin),
    /not found/,
  );
  await reviewProposal(shop, proposal.id, 0, "approve", admin);
  loaded = await loadReview(shop, run.id);
  assert.equal(
    loaded?.proposals.find((p) => p.id === proposal.id)?.status,
    "approved",
  );
  assert.equal(
    loaded?.proposals.find((p) => p.id === proposal.id)?.events.length,
    1,
  );
  assert.equal(mutations, 0);
});
test("bulk approval only changes the selected page IDs and keeps global counts accurate", async () => {
  const run = await createReview(shop, admin);
  const before = (await loadReview(shop, run.id))!;
  const selected = before.proposals[0];
  assert.deepEqual(await bulkApprove(shop, run.id, admin, [selected.id]), { approved: 1, stale: 0 });
  const after = (await loadReview(shop, run.id))!;
  assert.equal(after.proposalCounts.approved, 1);
  assert.equal(after.proposals.filter(p => p.status === "pending").length, before.proposals.length - 1);
  await assert.rejects(() => bulkApprove(shop, run.id, admin, []), /between 1 and 50/);
  await assert.rejects(() => bulkApprove(shop, run.id, admin, Array(51).fill(selected.id)), /between 1 and 50/);
});
test("stale form revisions cannot overwrite a later decision", async () => {
  const run = await createReview(shop, admin);
  const p = (await loadReview(shop, run.id))!.proposals[0];
  await reviewProposal(shop, p.id, 0, "reject", admin);
  await assert.rejects(
    () => reviewProposal(shop, p.id, 0, "approve", admin),
    /changed/,
  );
  assert.equal(
    (await loadReview(shop, run.id))!.proposals.find((x) => x.id === p.id)
      ?.status,
    "rejected",
  );
});
test("source changes block approval and leave an audit event", async () => {
  const run = await createReview(shop, admin);
  const p = (await loadReview(shop, run.id))!.proposals[0];
  description = "Electrical: 230V, 1 phase.";
  assert.equal(
    (await reviewProposal(shop, p.id, 0, "approve", admin)).status,
    "stale",
  );
  const reloaded = (await loadReview(shop, run.id))!.proposals.find(
    (x) => x.id === p.id,
  )!;
  assert.equal(reloaded.events[0].action, "source_changed");
  description = "Electrical: 208V, 3 phase. 30,000 BTU/hr.";
});
test("editing needs explicit merchant evidence, invalidates approval and is excluded from bulk approval", async () => {
  const run = await createReview(shop, admin);
  const rows = (await loadReview(shop, run.id))!.proposals;
  const p = rows.find((p) => JSON.parse(p.proposalJson).field === "voltage")!;
  await reviewProposal(shop, p.id, 0, "approve", admin);
  await assert.rejects(
    () => reviewProposal(shop, p.id, 1, "edit", admin, "230", false),
    /explicit confirmation/,
  );
  await reviewProposal(shop, p.id, 1, "edit", admin, "230", true);
  const result = await bulkApprove(shop, run.id, admin);
  assert.equal(result.approved, 2);
  const changed = (await loadReview(shop, run.id))!.proposals.find(
    (x) => x.id === p.id,
  )!;
  assert.equal(changed.status, "pending");
  assert.equal(JSON.parse(changed.proposalJson).evidence.source, "merchant");
  assert.equal(changed.events.length, 2);
  await reviewProposal(shop, p.id, 2, "approve", admin);
  assert.equal(mutations, 0);
});
test("missing-fact form requires attestation and prevents duplicate target proposals", async () => {
  description = "Stainless range, specifications unavailable.";
  const run = await createReview(shop, admin);
  await assert.rejects(
    () =>
      addMerchantFact(shop, run.id, "p1", null, "voltage", "208", false, admin),
    /Confirm/,
  );
  const p = await addMerchantFact(
    shop,
    run.id,
    "p1",
    null,
    "voltage",
    "208",
    true,
    admin,
  );
  assert.equal(p.status, "pending");
  await assert.rejects(() =>
    addMerchantFact(shop, run.id, "p1", null, "voltage", "230", true, admin),
  );
  assert.equal((await loadReview(shop, run.id))!.proposals.length, 1);
  description = "Electrical: 208V, 3 phase. 30,000 BTU/hr.";
});
test("uninstall erases review sources, decisions and audit records", async () => {
  const run = await createReview(shop, admin);
  await disableShop(shop);
  assert.equal(await loadReview(shop, run.id), null);
  assert.equal(await db.catalogReviewEvent.count(), 0);
  assert.equal(mutations, 0);
});

test("review reader refuses partial errors, other-store data and removed products", async () => {
  const { readSuggestionSources } =
    await import("../app/services/catalog-review/reader.server");
  await assert.rejects(
    () =>
      readSuggestionSources(
        {
          graphql: async () => ({
            ok: true,
            json: async () => ({
              errors: [{ message: "denied" }],
              data: { shop: { myshopifyDomain: shop }, nodes: [node()] },
            }),
          }),
        },
        shop,
        ["p1"],
      ),
    /incomplete/,
  );
  await assert.rejects(
    () =>
      readSuggestionSources(
        {
          graphql: async () => ({
            ok: true,
            json: async () => ({
              data: {
                shop: { myshopifyDomain: "other.myshopify.com" },
                nodes: [node()],
              },
            }),
          }),
        },
        shop,
        ["p1"],
      ),
    /different store/,
  );
  await assert.rejects(
    () =>
      readSuggestionSources(
        {
          graphql: async () => ({
            ok: true,
            json: async () => ({
              data: { shop: { myshopifyDomain: shop }, nodes: [null] },
            }),
          }),
        },
        shop,
        ["p1"],
      ),
    /removed/,
  );
});

test("engine drafts persist with exact ownership and scores, but cannot be approved or bulk approved", async () => {
  const { saveEngineDrafts } =
    await import("../app/services/catalog-review/drafts.server");
  const { readSuggestionSources } =
    await import("../app/services/catalog-review/reader.server");
  const { sourceFingerprint } =
    await import("../app/services/catalog-review/engine");
  const { draft } = await import("./fixtures/catalog-proposal-v2");
  await db.qASettings.update({ where: { shop }, data: { installed: true } });
  const gid = "gid://shopify/Product/1";
  const gidVariant = "gid://shopify/ProductVariant/2";
  const reader = {
    graphql: async () => ({
      ok: true,
      json: async () => ({
        data: {
          shop: { myshopifyDomain: shop },
          nodes: [
            {
              ...node(),
              id: gid,
              variants: {
                nodes: [{ ...node().variants.nodes[0], id: gidVariant }],
                pageInfo: { hasNextPage: false },
              },
            },
          ],
        },
      }),
    }),
  };
  const current = (await readSuggestionSources(reader, shop, [gid]))
    .products[0];
  const item = draft({
    productId: gid,
    productTitle: current.title,
    expectedBefore: current.title,
    snapshotHash: sourceFingerprint(current),
  });
  const run = await saveEngineDrafts(shop, [item], reader);
  const loaded = (await loadReview(shop, run.id))!;
  const p = loaded.proposals[0];
  assert.equal(p.status, "engine_draft");
  assert.equal(JSON.parse(p.proposalJson).confidence, 0.92);
  assert.equal(await loadReview("other.myshopify.com", run.id), null);
  await assert.rejects(
    () => reviewProposal(shop, p.id, 0, "approve", reader),
    /review-only/,
  );
  assert.deepEqual(await bulkApprove(shop, run.id, reader), {
    approved: 0,
    stale: 0,
  });
  // Even a stale/corrupted status must not convert a high score into approval.
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { status: "pending" },
  });
  assert.deepEqual(await bulkApprove(shop, run.id, reader), {
    approved: 0,
    stale: 0,
  });
  for (const invalid of [
    { ...item, snapshotHash: "b".repeat(64) },
    {
      ...item,
      evidence: {
        source: "store_description",
        location: "description",
        quote: "invented 999V",
      },
    },
    { ...item, expectedBefore: "wrong title" },
    {
      ...item,
      variantId: "gid://shopify/ProductVariant/999",
      variantTitle: "Wrong",
      target: { kind: "variant_field", field: "barcode" },
    },
  ])
    await assert.rejects(() => saveEngineDrafts(shop, [invalid], reader));
  await assert.rejects(
    () => saveEngineDrafts(shop, [item, item], reader),
    /Duplicate/,
  );
  assert.equal(mutations, 0);
});

test("engine generation saves source-backed drafts and missing facts from one scan", async () => {
  let reads = 0;
  const reader = {
    graphql: async (
      query: string,
      options?: { variables: Record<string, unknown> },
    ) => {
      assert.match(query, /^query/);
      reads++;
      if (query.includes("ReviewBatch")) {
        assert.equal(options?.variables.first, 10);
        assert.match(query, /amperage:metafield/);
        assert.match(query, /wattage:metafield/);
      }
      const product = {
        ...node(),
        id: "gid://shopify/Product/10",
        description: "Commercial range.",
        amperage: null,
        wattage: null,
        variants: {
          nodes: [
            {
              ...node().variants.nodes[0],
              id: "gid://shopify/ProductVariant/20",
              selectedOptions: [
                { name: "Voltage", value: "208V" },
                { name: "Amperage", value: "12.5 A" },
                { name: "Input Power", value: "1200 W" },
              ],
              amperage: null,
              wattage: { value: "1000", type: "number_decimal" },
            },
          ],
          pageInfo: { hasNextPage: false },
        },
      };
      const payload = query.includes("EngineReviewTarget")
        ? {
            node: {
              id: product.variants.nodes[0].id,
              __typename: "ProductVariant",
              product: { id: product.id },
              target:
                options?.variables.key === "wattage"
                  ? product.variants.nodes[0].wattage
                  : null,
            },
          }
        : query.includes("ReviewProducts(")
          ? { nodes: [product] }
          : {
              products: { nodes: [product], pageInfo: { hasNextPage: false } },
            };
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            ...payload,
          },
        }),
      };
    },
  };
  const { queueRun } = await import("../app/services/qa/store.server");
  const { drainQueue } = await import("../app/services/qa/runner.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER);
  assert.equal((await queueRun(shop, CATALOG_REVIEW_TRIGGER)).id, job.id);
  await assert.rejects(() => queueRun(shop), /Another scan/);
  await drainQueue({
    adminFor: async (requestedShop) => {
      assert.equal(requestedShop, shop);
      return reader;
    },
  });
  const completed = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(completed.status, "complete");
  const summary = JSON.parse(completed.summaryJson!);
  const run = await loadReview(shop, summary.reviewId);
  assert.ok(run);
  assert.equal(reads, 1);
  assert.equal(run.moreProducts, false);
  assert.equal(JSON.parse(run.unresolvedJson).length, 2);
  assert.equal(run.proposals.length, 3);
  const drafts = new Map(
    run.proposals.map((row) => [JSON.parse(row.proposalJson).target.key, row]),
  );
  const row = drafts.get("voltage")!;
  assert.equal(
    JSON.parse(drafts.get("amperage")!.proposalJson).proposedValue,
    "12.5",
  );
  assert.equal(
    JSON.parse(drafts.get("wattage")!.proposalJson).expectedBefore,
    "1000",
  );
  assert.equal(
    JSON.parse(drafts.get("wattage")!.proposalJson).proposedValue,
    "1200",
  );
  const proposal = JSON.parse(row.proposalJson);
  assert.equal(row.status, "engine_draft");
  assert.equal(proposal.variantId, "gid://shopify/ProductVariant/20");
  assert.equal(proposal.target.owner, "variant");
  assert.equal(proposal.evidence.location, "Voltage");
  assert.equal(proposal.proposedValue, "208");
  assert.equal(proposal.confidence, undefined);
  assert.deepEqual(await bulkApprove(shop, run.id, reader), {
    approved: 0,
    stale: 0,
  });
  assert.equal(reads, 1);
  const { reviewEngineDraft } =
    await import("../app/services/catalog-review/engine-review.server");
  for (const draft of drafts.values()) {
    const decision = await reviewEngineDraft(
      shop,
      draft.id,
      draft.revision,
      "approve",
      reader,
      true,
    );
    assert.equal(decision.status, "review_approved");
  }
  assert.equal(reads, 7);
});

test("catalog queue failures release the active slot without saving a partial review", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeRun } = await import("../app/services/qa/runner.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const before = await db.catalogReviewRun.count({ where: { shop } });
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER);
  await executeRun(job.id, {
    adminFor: async () => {
      throw new Error("offline");
    },
  });
  const failed = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(failed.status, "error");
  assert.equal(failed.summaryJson, null);
  assert.equal(await db.catalogReviewRun.count({ where: { shop } }), before);
  const settings = await db.qASettings.findUniqueOrThrow({ where: { shop } });
  assert.equal(settings.activeRunId, null);
});

test("catalog scan resumes after a failed page without reading the saved page again", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeRun } = await import("../app/services/qa/runner.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER);
  const cursors: unknown[] = [];
  let fail = true;
  const adminFor = async () => ({
    graphql: async (
      query: string,
      options?: { variables: Record<string, unknown> },
    ) => {
      assert.match(query, /ReviewBatch/);
      const after = options?.variables.after;
      cursors.push(after);
      if (after === "first-page" && fail) throw new Error("interrupted");
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            products: {
              nodes: [
                {
                  ...node(),
                  id: after ? "p2" : "p1",
                  amperage: null,
                  wattage: null,
                  variants: { nodes: [], pageInfo: { hasNextPage: false } },
                },
              ],
              pageInfo: {
                hasNextPage: !after,
                endCursor: after ? "last-page" : "first-page",
              },
            },
          },
        }),
      };
    },
  });
  await executeRun(job.id, { adminFor });
  const failed = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(failed.status, "error");
  assert.equal(JSON.parse(failed.summaryJson!).productsScanned, 1);
  assert.equal(JSON.parse(failed.discoveryJson!).after, "first-page");
  await assert.rejects(
    () => queueRun("other.myshopify.com", CATALOG_REVIEW_TRIGGER, job.id),
    /cannot be resumed/,
  );
  fail = false;
  assert.equal(
    (await queueRun(shop, CATALOG_REVIEW_TRIGGER, job.id)).id,
    job.id,
  );
  await executeRun(job.id, { adminFor });
  const complete = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(complete.status, "complete");
  assert.equal(complete.discoveryJson, null);
  const review = await loadReview(
    shop,
    JSON.parse(complete.summaryJson!).reviewId,
  );
  assert.deepEqual(
    JSON.parse(review!.sourcesJson).map(
      (product: { id: string }) => product.id,
    ),
    ["p1", "p2"],
  );
  assert.deepEqual(cursors, [null, "first-page", "first-page"]);
});

test("catalog scan stops at 50 even when Shopify returns a short intermediate page", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeRun } = await import("../app/services/qa/runner.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER);
  const sizes: number[] = [];
  await executeRun(job.id, {
    adminFor: async () => ({
      graphql: async (query, options) => {
        assert.match(query, /ReviewBatch/);
        const after = Number(options?.variables.after ?? 0);
        const first = Number(options?.variables.first);
        sizes.push(first);
        const count = after === 0 ? first - 1 : first;
        const end = after + count;
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: shop },
              products: {
                nodes: Array.from({ length: count }, (_, index) => ({
                  ...node(),
                  id: `gid://shopify/Product/${after + index + 1}`,
                  amperage: null,
                  wattage: null,
                  variants: { nodes: [], pageInfo: { hasNextPage: false } },
                })),
                pageInfo: { hasNextPage: end < 51, endCursor: String(end) },
              },
            },
          }),
        };
      },
    }),
  });
  const complete = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(complete.status, "complete");
  const summary = JSON.parse(complete.summaryJson!);
  const review = await loadReview(shop, summary.reviewId);
  assert.equal(summary.productsScanned, 50);
  assert.equal(JSON.parse(review!.sourcesJson).length, 50);
  assert.equal(review!.moreProducts, true);
  assert.deepEqual(sizes, [10, 10, 10, 10, 10, 1]);
});

test("queued Gemini review saves only independently supported model evidence and still requires approval", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeCatalogReview } = await import("../app/services/catalog-review/worker.server");
  const { reviewEngineDraft } = await import("../app/services/catalog-review/engine-review.server");
  const { CATALOG_REVIEW_TRIGGER } = await import("../app/services/catalog-review/contract");
  const { MockExtractionProvider } = await import("../engine/ai/adapter");
  const product = {
    ...node(),
    id: "gid://shopify/Product/500",
    description: "Electrical: 208V, 3 phase. 30,000 BTU/hr.",
    amperage: null,
    wattage: null,
    variants: {
      nodes: [{
        ...node().variants.nodes[0],
        id: "gid://shopify/ProductVariant/501",
        amperage: null,
        wattage: null,
      }],
      pageInfo: { hasNextPage: false },
    },
  };
  const reader = {
    graphql: async (query: string) => {
      assert.doesNotMatch(query, /mutation/);
      const data = query.includes("EngineReviewTarget")
        ? { node: { id: product.id, __typename: "Product", title: product.title, descriptionHtml: product.description, target: null } }
        : query.includes("ReviewProducts(")
          ? { nodes: [product] }
          : { products: { nodes: [product], pageInfo: { hasNextPage: false } } };
      return { ok: true, json: async () => ({ data: { shop: { myshopifyDomain: shop }, ...data } }) };
    },
  };
  const provider = new MockExtractionProvider({
    verticalMetafields: {
      voltage: { value: "208", quote: "Electrical: 208V", confidence: 1 },
      electrical_phase: { value: "1", quote: "Electrical: 208V", confidence: 1 },
    },
  });
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER);
  await executeCatalogReview(job.id, shop, async () => reader, provider);
  const complete = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(complete.status, "complete");
  const summary = JSON.parse(complete.summaryJson!);
  assert.equal(summary.ai.attempted, 1);
  assert.equal(summary.ai.completed, 1);
  assert.equal(summary.ai.supportedDrafts, 1);
  assert.ok(summary.ai.estimatedCostUsd > 0);
  const review = await loadReview(shop, summary.reviewId);
  assert.ok(review);
  const voltage = review.proposals.find(
    (row) => JSON.parse(row.proposalJson).target.key === "voltage",
  );
  assert.ok(voltage);
  assert.equal(voltage.status, "engine_draft");
  const draft = JSON.parse(voltage.proposalJson);
  assert.equal(draft.evidence.quote, "Electrical: 208V");
  assert.match(draft.reason, /AI proposed/);
  const phase = review.proposals.map((row) => JSON.parse(row.proposalJson))
    .find((proposal) => proposal.target.key === "electrical_phase");
  assert.equal(phase.proposedValue, "3");
  assert.doesNotMatch(phase.reason, /AI proposed/);
  await assert.rejects(
    () => reviewEngineDraft(shop, voltage.id, voltage.revision, "approve", reader),
    /Confirm/,
  );
  assert.equal(
    (await reviewEngineDraft(shop, voltage.id, voltage.revision, "approve", reader, true)).status,
    "review_approved",
  );
});

test("scan all products auto-continues across batches into one review run", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { drainQueue } = await import("../app/services/qa/runner.server");
  const { CATALOG_REVIEW_TRIGGER, CATALOG_REVIEW_MAX_SAVED_SOURCES } =
    await import("../app/services/catalog-review/contract");
  const totalProducts = 1050;
  const seenCursors: unknown[] = [];
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, {
    mode: "all",
  });
  await drainQueue({
    adminFor: async () => ({
      graphql: async (query, options) => {
        assert.match(query, /ReviewBatch/);
        const after = Number(options?.variables.after ?? 0);
        const first = Number(options?.variables.first ?? 10);
        seenCursors.push(options?.variables.after ?? null);
        const remaining = totalProducts - after;
        const count = Math.max(0, Math.min(first, remaining));
        const end = after + count;
        return {
          ok: true,
          json: async () => ({
            data: {
              shop: { myshopifyDomain: shop },
              products: {
                nodes: Array.from({ length: count }, (_, idx) => {
                  const n = after + idx + 1;
                  return {
                    ...node(),
                    id: `gid://shopify/Product/${10000 + n}`,
                    title: `Range ${n}`,
                    description: "Electrical: 208V.",
                    amperage: null,
                    wattage: null,
                    variants: {
                      nodes: [
                        {
                          ...node().variants.nodes[0],
                          id: `gid://shopify/ProductVariant/${10000 + n}`,
                          amperage: null,
                          wattage: null,
                        },
                      ],
                      pageInfo: { hasNextPage: false },
                    },
                  };
                }),
                pageInfo: {
                  hasNextPage: end < totalProducts,
                  endCursor: String(end),
                },
              },
            },
          }),
        };
      },
    }),
  });
  const complete = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(complete.status, "complete");
  assert.equal(complete.discoveryJson, null);
  const summary = JSON.parse(complete.summaryJson!);
  assert.equal(summary.mode, "all");
  assert.equal(summary.productsScanned, 1050);
  assert.equal(summary.batchesCompleted, 21);
  assert.equal(summary.moreProducts, false);
  assert.equal(summary.drafts, 1050);
  const review = await loadReview(shop, summary.reviewId);
  assert.ok(review);
  assert.equal(review.proposals.length, 50);
  assert.equal(review.proposalCounts.total, 1050);
  const proposalIds = new Set<string>();
  let page = review;
  for (;;) {
    assert.ok(page.proposals.length <= 50);
    for (const row of page.proposals) {
      assert.ok(!proposalIds.has(row.id), "proposal pages must not overlap");
      proposalIds.add(row.id);
    }
    if (!page.proposalPage.hasNextPage) break;
    page = (await loadReview(shop, summary.reviewId, {after: page.proposalPage.nextCursor!}))!;
  }
  assert.equal(proposalIds.size, 1050);
  assert.equal(await loadReview("other.myshopify.com", summary.reviewId), null);
  await assert.rejects(() => loadReview(shop, summary.reviewId, {after: "foreign-cursor"}), /cursor/);
  assert.equal(review.moreProducts, false);
  assert.equal(
    JSON.parse(review.sourcesJson).length,
    CATALOG_REVIEW_MAX_SAVED_SOURCES,
  );
  assert.equal(seenCursors[0], null);
  assert.equal(seenCursors.at(-1), "1040");
  const settings = await db.qASettings.findUniqueOrThrow({ where: { shop } });
  assert.equal(settings.activeRunId, null);
});

test("scan all products accumulates AI usage across batches and stops AI on over-budget", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeCatalogReview } =
    await import("../app/services/catalog-review/worker.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const { MockExtractionProvider } = await import("../engine/ai/adapter");
  const totalProducts = 60;
  const reader = {
    graphql: async (_query: string, options?: { variables: Record<string, unknown> }) => {
      const after = Number(options?.variables.after ?? 0);
      const first = Number(options?.variables.first ?? 10);
      const count = Math.max(0, Math.min(first, totalProducts - after));
      const end = after + count;
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            products: {
              nodes: Array.from({ length: count }, (_, idx) => {
                const n = after + idx + 1;
                return {
                  ...node(),
                  id: `gid://shopify/Product/${20000 + n}`,
                  title: `Cooler ${n}`,
                  description: "Electrical: 208V.",
                  amperage: null,
                  wattage: null,
                  variants: {
                    nodes: [
                      {
                        ...node().variants.nodes[0],
                        id: `gid://shopify/ProductVariant/${20000 + n}`,
                        amperage: null,
                        wattage: null,
                      },
                    ],
                    pageInfo: { hasNextPage: false },
                  },
                };
              }),
              pageInfo: {
                hasNextPage: end < totalProducts,
                endCursor: String(end),
              },
            },
          },
        }),
      };
    },
  };
  const provider = new MockExtractionProvider({
    verticalMetafields: {
      voltage: { value: "208", quote: "Electrical: 208V", confidence: 1 },
    },
  });
  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, {
    mode: "all",
  });
  await executeCatalogReview(job.id, shop, async () => reader, provider);
  const afterBatch1 = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(afterBatch1.status, "queued");
  const s1 = JSON.parse(afterBatch1.summaryJson!);
  assert.equal(s1.ai.attempted, 10);
  assert.equal(s1.ai.completed, 10);
  assert.equal(s1.ai.supportedDrafts, 10);
  assert.ok(s1.ai.estimatedCostUsd > 0);

  await executeCatalogReview(job.id, shop, async () => reader, provider);
  const complete = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(complete.status, "complete");
  const s2 = JSON.parse(complete.summaryJson!);
  assert.equal(s2.productsScanned, 60);
  assert.equal(s2.batchesCompleted, 2);
  assert.equal(s2.ai.attempted, 20);
  assert.equal(s2.ai.completed, 20);
  assert.equal(s2.ai.supportedDrafts, 20);
  assert.equal(s2.ai.estimatedCostUsd, Number((s1.ai.estimatedCostUsd * 2).toFixed(6)));

  let aiCallsAfterOverBudget = 0;
  const overBudgetProvider = {
    name: "Over budget test",
    generateFixes: async (p: Parameters<typeof provider.generateFixes>[0], f: Parameters<typeof provider.generateFixes>[1]) => {
      aiCallsAfterOverBudget++;
      const res = await provider.generateFixes(p, f);
      return {
        ...res,
        tokenUsage: { ...res.tokenUsage, estimatedCostUsd: 0.05, withinBudget: false },
      };
    },
  };
  const job2 = await queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, {
    mode: "all",
  });
  await executeCatalogReview(job2.id, shop, async () => reader, overBudgetProvider);
  assert.equal(aiCallsAfterOverBudget, 1);
  await executeCatalogReview(job2.id, shop, async () => reader, overBudgetProvider);
  assert.equal(aiCallsAfterOverBudget, 1);
  const done2 = await db.qARun.findUniqueOrThrow({ where: { id: job2.id } });
  assert.equal(done2.status, "complete");
  assert.equal(JSON.parse(done2.summaryJson!).ai.overBudget, true);
});

test("pause and resume controls preserve progress, enforce tenant isolation, and avoid duplicate work", async () => {
  const { queueRun } = await import("../app/services/qa/store.server");
  const { executeCatalogReview, pauseCatalogReview } =
    await import("../app/services/catalog-review/worker.server");
  const { CATALOG_REVIEW_TRIGGER } =
    await import("../app/services/catalog-review/contract");
  const totalProducts = 75;
  const cursors: unknown[] = [];
  const adminFor = async () => ({
    graphql: async (_query: string, options?: { variables: Record<string, unknown> }) => {
      const after = Number(options?.variables.after ?? 0);
      const first = Number(options?.variables.first ?? 10);
      cursors.push(options?.variables.after ?? null);
      const count = Math.max(0, Math.min(first, totalProducts - after));
      const end = after + count;
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: { myshopifyDomain: shop },
            products: {
              nodes: Array.from({ length: count }, (_, idx) => {
                const n = after + idx + 1;
                return {
                  ...node(),
                  id: `gid://shopify/Product/${30000 + n}`,
                  title: `Fryer ${n}`,
                  description: "Electrical: 208V.",
                  amperage: null,
                  wattage: null,
                  variants: {
                    nodes: [
                      {
                        ...node().variants.nodes[0],
                        id: `gid://shopify/ProductVariant/${30000 + n}`,
                        amperage: null,
                        wattage: null,
                      },
                    ],
                    pageInfo: { hasNextPage: false },
                  },
                };
              }),
              pageInfo: {
                hasNextPage: end < totalProducts,
                endCursor: String(end),
              },
            },
          },
        }),
      };
    },
  });

  const job = await queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, {
    mode: "all",
  });
  await executeCatalogReview(job.id, shop, adminFor);
  const queuedAfterBatch1 = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(queuedAfterBatch1.status, "queued");
  const b1Summary = JSON.parse(queuedAfterBatch1.summaryJson!);
  assert.equal(b1Summary.productsScanned, 50);
  assert.equal(b1Summary.batchesCompleted, 1);
  const partialReview = await loadReview(shop, b1Summary.reviewId);
  assert.equal(partialReview?.proposals.length, 50);

  assert.deepEqual(
    await pauseCatalogReview("other.myshopify.com", job.id),
    { paused: false },
  );
  assert.deepEqual(await pauseCatalogReview(shop, job.id), { paused: true });
  const pausedRun = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(pausedRun.status, "paused");
  assert.ok(pausedRun.discoveryJson);
  assert.equal(
    (await db.qASettings.findUniqueOrThrow({ where: { shop } })).activeRunId,
    null,
  );

  await assert.rejects(
    () => queueRun("other.myshopify.com", CATALOG_REVIEW_TRIGGER, job.id),
    /cannot be resumed/,
  );
  const resumed = await queueRun(shop, CATALOG_REVIEW_TRIGGER, job.id);
  assert.equal(resumed.id, job.id);
  assert.equal(resumed.status, "queued");

  await executeCatalogReview(job.id, shop, adminFor);
  const completed = await db.qARun.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(completed.status, "complete");
  const finalSummary = JSON.parse(completed.summaryJson!);
  assert.equal(finalSummary.productsScanned, 75);
  assert.equal(finalSummary.batchesCompleted, 2);
  assert.equal(finalSummary.reviewId, b1Summary.reviewId);
  assert.equal(finalSummary.drafts, 75);
  const finalReview = await loadReview(shop, finalSummary.reviewId);
  assert.equal(finalReview?.proposals.length, 50);
  assert.equal(finalReview?.proposalCounts.total, 75);
  assert.deepEqual(cursors, [null, "10", "20", "30", "40", "50", "60", "70"]);

  const earlyJob = await queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, {
    mode: "first_50",
  });
  assert.deepEqual(await pauseCatalogReview(shop, earlyJob.id), { paused: true });
  const earlyPaused = await db.qARun.findUniqueOrThrow({ where: { id: earlyJob.id } });
  assert.equal(earlyPaused.status, "paused");
  assert.ok(earlyPaused.discoveryJson);
  await queueRun(shop, CATALOG_REVIEW_TRIGGER, earlyJob.id);
  await executeCatalogReview(earlyJob.id, shop, adminFor);
  const earlyDone = await db.qARun.findUniqueOrThrow({ where: { id: earlyJob.id } });
  assert.equal(earlyDone.status, "complete");
});

test("estimateCatalogReviewAiUsage returns bounded estimates for first 50 and all products", async () => {
  const { estimateCatalogReviewAiUsage } =
    await import("../app/services/catalog-review/contract");
  assert.deepEqual(estimateCatalogReviewAiUsage("first_50", 10000, true), {
    estimatedBatches: 1,
    maxAiProducts: 10,
    maxEstimatedCostUsd: 0.2,
  });
  assert.deepEqual(estimateCatalogReviewAiUsage("all", 115, true), {
    estimatedBatches: 3,
    maxAiProducts: 30,
    maxEstimatedCostUsd: 0.6,
  });
  assert.deepEqual(estimateCatalogReviewAiUsage("all", null, true), {
    estimatedBatches: null,
    maxAiProducts: null,
    maxEstimatedCostUsd: null,
  });
  assert.deepEqual(estimateCatalogReviewAiUsage("all", 115, false), {
    estimatedBatches: 3,
    maxAiProducts: 0,
    maxEstimatedCostUsd: 0,
  });
});

function reviewProbeReader(probeShop: string, total: number) {
  return {
    graphql: async (_query: string, options?: {variables: Record<string,unknown>}) => {
      const after = Number(options?.variables.after ?? 0);
      const count = Math.min(Number(options?.variables.first ?? 10), total-after);
      const end = after + count;
      return {ok:true,json:async()=>({data:{shop:{myshopifyDomain:probeShop},products:{nodes:Array.from({length:count},(_,i)=>({
        ...node(),id:`gid://shopify/Product/${after+i+1}`,title:`Probe ${after+i+1}`,description:'Electrical: 208V.',amperage:null,wattage:null,
        variants:{nodes:[{...node().variants.nodes[0],id:`gid://shopify/ProductVariant/${after+i+1}`,amperage:null,wattage:null}],pageInfo:{hasNextPage:false}}
      })),pageInfo:{hasNextPage:end<total,endCursor:String(end)}}}})};
    }
  };
}

test('pause during an AI request finishes and accounts for the current batch without replay', async () => {
  const {queueRun}=await import('../app/services/qa/store.server');
  const {executeCatalogReview,pauseCatalogReview}=await import('../app/services/catalog-review/worker.server');
  const {CATALOG_REVIEW_TRIGGER,catalogPauseRequested}=await import('../app/services/catalog-review/contract');
  const {MockExtractionProvider}=await import('../engine/ai/adapter');
  const probeShop='pause-inflight-fixed.myshopify.com';
  const reader=reviewProbeReader(probeShop,60);
  const base=new MockExtractionProvider({verticalMetafields:{voltage:{value:'208',quote:'Electrical: 208V',confidence:1}}});
  const job=await queueRun(probeShop,CATALOG_REVIEW_TRIGGER,undefined,{mode:'all'});
  const calledIds:string[]=[];
  let spent=0;
  const provider={name:base.name,generateFixes:async (...args:Parameters<typeof base.generateFixes>)=>{
    calledIds.push(args[0].id);
    if(calledIds.length===1) await pauseCatalogReview(probeShop,job.id);
    const result=await base.generateFixes(...args);
    spent+=result.tokenUsage.estimatedCostUsd;
    return result;
  }};
  await executeCatalogReview(job.id,probeShop,async()=>reader,provider);
  const paused=await db.qARun.findUniqueOrThrow({where:{id:job.id}});
  assert.equal(paused.status,'paused');
  assert.equal(JSON.parse(paused.summaryJson!).productsScanned,50);
  assert.equal(JSON.parse(paused.summaryJson!).ai.completed,10);
  assert.equal(calledIds.length,10);
  assert.equal((await db.qASettings.findUniqueOrThrow({where:{shop:probeShop}})).activeRunId,null);
  const resumed=await queueRun(probeShop,CATALOG_REVIEW_TRIGGER,job.id);
  assert.equal(catalogPauseRequested(resumed.requestJson),false);
  await executeCatalogReview(job.id,probeShop,async()=>reader,provider);
  const done=await db.qARun.findUniqueOrThrow({where:{id:job.id}});
  const summary=JSON.parse(done.summaryJson!);
  assert.equal(done.status,'complete');
  assert.equal(summary.productsScanned,60);
  assert.equal(calledIds.length,20);
  assert.equal(summary.ai.attempted,calledIds.length);
  assert.equal(summary.ai.completed,calledIds.length);
  assert.equal(summary.ai.estimatedCostUsd,Number(spent.toFixed(6)));
  assert.equal(new Set(calledIds).size,calledIds.length);
});

test('throttled catalog batch wakes up without browser polling or policy scheduler', async()=>{
  const {queueRun}=await import('../app/services/qa/store.server');
  const {drainQueue}=await import('../app/services/qa/runner.server');
  const {CATALOG_REVIEW_TRIGGER}=await import('../app/services/catalog-review/contract');
  const probeShop='background-wakeup-fixed.myshopify.com';
  const reader=reviewProbeReader(probeShop,60);
  let responses=0;
  const throttledReader={graphql:async (...args:Parameters<typeof reader.graphql>)=>{
    const response=await reader.graphql(...args);
    return {...response,json:async()=>{
      const body=await response.json();
      responses++;
      return {...body,...(responses===5?{extensions:{cost:{throttleStatus:{currentlyAvailable:499,restoreRate:1000}}}}:{})};
    }};
  }};
  const job=await queueRun(probeShop,CATALOG_REVIEW_TRIGGER,undefined,{mode:'all'});
  await drainQueue({adminFor:async()=>throttledReader});
  const queued=await db.qARun.findUniqueOrThrow({where:{id:job.id}});
  assert.equal(queued.status,'queued');
  assert.ok(queued.notBefore);
  const deadline=Date.now()+5000;
  let result=queued;
  while(result.status!=='complete' && Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,25));
    result=await db.qARun.findUniqueOrThrow({where:{id:job.id}});
  }
  assert.equal(result.status,'complete');
  assert.equal(JSON.parse(result.summaryJson!).productsScanned,60);
});

test('full-catalog batches yield to another store instead of monopolizing the queue',async()=>{
  const {queueRun}=await import('../app/services/qa/store.server');
  const {drainQueue}=await import('../app/services/qa/runner.server');
  const {CATALOG_REVIEW_TRIGGER}=await import('../app/services/catalog-review/contract');
  const a='fair-a.myshopify.com',b='fair-b.myshopify.com';
  const first=await queueRun(a,CATALOG_REVIEW_TRIGGER,undefined,{mode:'all'});
  const second=await queueRun(b,CATALOG_REVIEW_TRIGGER,undefined,{mode:'all'});
  const order:string[]=[];
  await drainQueue({adminFor:async shop=>{order.push(shop);return reviewProbeReader(shop,shop===a?100:1);}});
  assert.deepEqual(order,[a,b,a]);
  assert.equal((await db.qARun.findUniqueOrThrow({where:{id:first.id}})).status,'complete');
  assert.equal((await db.qARun.findUniqueOrThrow({where:{id:second.id}})).status,'complete');
});
