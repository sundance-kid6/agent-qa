import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "engine-review-"));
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
const { default: db } = await import("../app/db.server");
const { reviewEngineDraft } =
  await import("../app/services/catalog-review/engine-review.server");
const { readSuggestionSources } =
  await import("../app/services/catalog-review/reader.server");
const { sourceFingerprint } =
  await import("../app/services/catalog-review/engine");
const { draft } = await import("./fixtures/catalog-proposal-v2");
const shop = "engine-review.myshopify.com";
const productId = "gid://shopify/Product/1",
  variantId = "gid://shopify/ProductVariant/2";
let title = "Prep table",
  html = "<p>Electrical: 208V.</p>",
  description = "Electrical: 208V. GTIN: 00012345678905.";
let barcodes: { value: string; type: string | null }[] = [];
let moreBarcodes = false,
  owner = productId,
  metaType = "number_decimal";
let mutations = 0;
let selectedOptions: { name: string; value: string }[] = [];
let onTarget: (() => Promise<void>) | undefined;
const admin = {
  graphql: async (query: string) => {
    if (query.includes("mutation")) {
      mutations++;
      throw new Error("No writes permitted in this suite");
    }
    if (query.includes("EngineReviewTarget")) await onTarget?.();
    const data = query.includes("EngineReviewTarget")
      ? {
          shop: { myshopifyDomain: shop },
          node: {
            id: owner,
            __typename: owner === productId ? "Product" : "ProductVariant",
            product: { id: productId },
            title,
            descriptionHtml: html,
            barcodes: {
              nodes: barcodes,
              pageInfo: { hasNextPage: moreBarcodes },
            },
            target: { value: "115", type: metaType },
          },
        }
      : {
          shop: { myshopifyDomain: shop },
          nodes: [
            {
              id: productId,
              title,
              description,
              updatedAt: "2026-11-06",
              voltage: null,
              phase: null,
              btu: null,
              variants: {
                nodes: [
                  {
                    id: variantId,
                    title: "208V",
                    selectedOptions,
                    voltage: null,
                    phase: null,
                    btu: null,
                  },
                ],
                pageInfo: { hasNextPage: false },
              },
            },
          ],
        };
    return { ok: true, json: async () => ({ data }) };
  },
};
async function setup(
  overrides: Record<string, unknown> = {},
  sourceDescription = "Electrical: 208V. GTIN: 00012345678905.",
  options: { name: string; value: string }[] = [],
) {
  title = "Prep table";
  html = "<p>Electrical: 208V.</p>";
  description = sourceDescription;
  selectedOptions = options;
  barcodes = [];
  moreBarcodes = false;
  owner = productId;
  metaType = "number_decimal";
  onTarget = undefined;
  await db.qASettings.upsert({
    where: { shop },
    create: { shop },
    update: { installed: true },
  });
  const source = (await readSuggestionSources(admin, shop, [productId]))
    .products[0];
  const p = draft({
    expectedBefore: title,
    snapshotHash: sourceFingerprint(source),
    ...overrides,
  });
  const run = await db.catalogReviewRun.create({
    data: {
      shop,
      schemaVersion: "catalog-review-v2-drafts",
      sourcesJson: JSON.stringify([source]),
      unresolvedJson: "[]",
      budgetJson: "null",
      proposals: {
        create: {
          targetKey: "draft",
          proposalJson: JSON.stringify(p),
          status: "engine_draft",
        },
      },
    },
    include: { proposals: true },
  });
  return run.proposals[0];
}
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
test("individual approval requires explicit source review and saves a distinct non-writable decision", async () => {
  const p = await setup();
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, false),
    /Confirm/,
  );
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 0, "approve", admin, true)).status,
    "review_approved",
  );
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
    include: { events: true },
  });
  assert.equal(row.revision, 1);
  assert.equal(row.events[0].action, "engine_approve");
  assert.equal(JSON.parse(row.events[0].afterJson).validation.attested, true);
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "reject", admin),
    /changed/,
  );
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 1, "reject", admin)).status,
    "review_rejected",
  );
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 2, "reset", admin)).status,
    "engine_draft",
  );
  assert.equal(mutations, 0);
});
test("native target baselines and source snapshots must still match", async () => {
  const p = await setup();
  title = "Merchant corrected title";
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /Source changed/,
  );
  const h = await setup({
    target: { kind: "product_field", field: "descriptionHtml" },
    expectedBefore: "old HTML",
    proposedValue: "<p>Electrical: 208V.</p>",
  });
  await assert.rejects(
    () => reviewEngineDraft(shop, h.id, 0, "approve", admin, true),
    /baseline/,
  );
});
test("unsafe or unsupported description markup is blocked before approval", async () => {
  for (const proposedValue of [
    "<script>alert(1)</script>",
    '<p onclick="bad()">208V</p>',
    "<iframe src=x></iframe>",
    "<img src=x onerror=bad()>",
  ]) {
    const p = await setup({
      target: { kind: "product_field", field: "descriptionHtml" },
      expectedBefore: html,
      proposedValue,
    });
    await assert.rejects(
      () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
      /markup/,
    );
  }
  const p = await setup({
    target: { kind: "product_field", field: "descriptionHtml" },
    expectedBefore: html,
    proposedValue: "<p><strong>Electrical:</strong> 208V.</p>",
  });
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 0, "approve", admin, true)).status,
    "review_approved",
  );
});
test("barcode approval requires a valid source-backed GTIN and an exact unambiguous variant baseline", async () => {
  const spec = {
    variantId,
    variantTitle: "208V",
    target: { kind: "variant_field", field: "barcode" },
    expectedBefore: null,
    proposedValue: "00012345678905",
    evidence: {
      source: "store_description",
      location: "description",
      quote: "GTIN: 00012345678905",
    },
  };
  const p = await setup(spec);
  owner = variantId;
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 0, "approve", admin, true)).status,
    "review_approved",
  );
  for (const change of [
    { proposedValue: "00000000" },
    { proposedValue: "00012345678906" },
    { proposedValue: "4006381333931" },
  ]) {
    const row = await setup({ ...spec, ...change });
    owner = variantId;
    await assert.rejects(
      () => reviewEngineDraft(shop, row.id, 0, "approve", admin, true),
      /GTIN|source/,
    );
  }
  const multi = await setup(spec);
  owner = variantId;
  barcodes = [
    { value: "00012345678905", type: "GTIN" },
    { value: "4006381333931", type: "EAN" },
  ];
  await assert.rejects(
    () => reviewEngineDraft(shop, multi.id, 0, "approve", admin, true),
    /multiple barcodes/,
  );
  barcodes = [];
  moreBarcodes = true;
  await assert.rejects(
    () => reviewEngineDraft(shop, multi.id, 0, "approve", admin, true),
    /multiple barcodes/,
  );
});
test("unregistered dynamic metafields and changed types cannot be approved", async () => {
  const p = await setup({
    target: {
      kind: "metafield",
      owner: "product",
      namespace: "specs",
      key: "fabric",
      type: "single_line_text_field",
    },
    proposedValue: "Cotton",
  });
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /registered/,
  );
  const q = await setup({
    target: {
      kind: "metafield",
      owner: "product",
      namespace: "agent_ready",
      key: "voltage",
      type: "number_decimal",
    },
    expectedBefore: "115",
    proposedValue: "208",
  });
  metaType = "single_line_text_field";
  await assert.rejects(
    () => reviewEngineDraft(shop, q.id, 0, "approve", admin, true),
    /type/,
  );
  metaType = "number_decimal";
  assert.equal(
    (await reviewEngineDraft(shop, q.id, 0, "approve", admin, true)).status,
    "review_approved",
  );
});
test("tenant, installation, revision, owner and expiry checks protect decisions", async () => {
  const p = await setup();
  await assert.rejects(
    () =>
      reviewEngineDraft("other.myshopify.com", p.id, 0, "approve", admin, true),
    /not found/,
  );
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 9, "approve", admin, true),
    /changed/,
  );
  owner = "gid://shopify/Product/999";
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /owner/,
  );
  owner = productId;
  await db.qASettings.update({ where: { shop }, data: { installed: false } });
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /not installed/,
  );
  await db.qASettings.update({ where: { shop }, data: { installed: true } });
  await db.catalogReviewRun.update({
    where: { id: p.runId },
    data: { createdAt: new Date(Date.now() - 31 * 86400000) },
  });
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /expired/,
  );
  assert.equal(mutations, 0);
});

test("a concurrent review decision cannot be overwritten after the network checks", async () => {
  const p = await setup();
  onTarget = async () => {
    await db.catalogProposal.update({
      where: { id: p.id },
      data: { revision: 1, status: "review_rejected" },
    });
  };
  await assert.rejects(
    () => reviewEngineDraft(shop, p.id, 0, "approve", admin, true),
    /changed/,
  );
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
    include: { events: true },
  });
  assert.equal(row.status, "review_rejected");
  assert.equal(row.events.length, 0);
  onTarget = undefined;
});

test("the real engine constructor can import through the adapter and save an individual review decision", async () => {
  const baseline = await setup();
  const { formatCoreSuggestion } = await import("../engine/data/schema");
  const { saveUnifiedEngineDrafts } =
    await import("../app/services/catalog-review/engine-adapter.server");
  const raw = formatCoreSuggestion({
    productId,
    productTitle: title,
    field: "title",
    expectedBefore: title,
    proposedValue: "208V prep table",
    quote: title,
    snapshotHash: JSON.parse(baseline.proposalJson).snapshotHash,
    reason: "Include the source-backed voltage in the title.",
  });
  const result = await saveUnifiedEngineDrafts(shop, [raw], admin);
  assert.equal(result.warnings.length, 2);
  const p = await db.catalogProposal.findFirstOrThrow({
    where: { runId: result.run.id },
  });
  assert.equal(p.status, "engine_draft");
  assert.equal(JSON.parse(p.proposalJson).confidence, undefined);
  assert.equal(
    (await reviewEngineDraft(shop, p.id, 0, "approve", admin, true)).status,
    "review_approved",
  );
  assert.equal(mutations, 0);
});

test("electrical ratings require an unambiguous labeled source and an unchanged target", async () => {
  for (const [key, value, quote] of [
    ["amperage", "12.5", "Rated current: 12.5 A"],
    ["wattage", "1200", "Input power: 1200 W"],
  ]) {
    const overrides = {
      target: {
        kind: "metafield",
        owner: "product",
        namespace: "agent_ready",
        key,
        type: "number_decimal",
      },
      expectedBefore: "115",
      proposedValue: value,
      evidence: { source: "store_description", location: "description", quote },
    };
    const p = await setup(overrides, quote + ".");
    const decision = await reviewEngineDraft(
      shop,
      p.id,
      p.revision,
      "approve",
      admin,
      true,
    );
    assert.equal(decision.status, "review_approved");
    for (const suffix of [" to 1500", " breaker", "; " + quote + " or 1500"]) {
      const ambiguous = await setup(overrides, quote + suffix + ".");
      await assert.rejects(
        () =>
          reviewEngineDraft(
            shop,
            ambiguous.id,
            ambiguous.revision,
            "approve",
            admin,
            true,
          ),
        /not supported/,
      );
    }
    const stale = await setup({ ...overrides, expectedBefore: "999" }, quote);
    await assert.rejects(
      () =>
        reviewEngineDraft(
          shop,
          stale.id,
          stale.revision,
          "approve",
          admin,
          true,
        ),
      /baseline changed/,
    );
  }
  assert.equal(mutations, 0);
});

test("wattage review uses the exact variant option", async () => {
  const overrides = {
    variantId,
    variantTitle: "208V",
    target: {
      kind: "metafield",
      owner: "variant",
      namespace: "agent_ready",
      key: "wattage",
      type: "number_decimal",
    },
    expectedBefore: "115",
    proposedValue: "1200",
    evidence: {
      source: "variant_option",
      location: "Input Power",
      quote: "1200",
    },
  };
  const options = [{ name: "Input Power", value: "1200" }];
  const p = await setup(overrides, "Prep table.", options);
  owner = variantId;
  assert.equal(
    (await reviewEngineDraft(shop, p.id, p.revision, "approve", admin, true))
      .status,
    "review_approved",
  );
  const ambiguous = await setup(overrides, "Prep table.", [
    ...options,
    { name: "Wattage", value: "1400" },
  ]);
  owner = variantId;
  await assert.rejects(
    () =>
      reviewEngineDraft(
        shop,
        ambiguous.id,
        ambiguous.revision,
        "approve",
        admin,
        true,
      ),
    /not supported/,
  );
});
