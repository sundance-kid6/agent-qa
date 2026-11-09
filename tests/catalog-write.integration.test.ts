import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "catalog-write-"));
writeFileSync(join(dir, "write.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "write.db");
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
const { sourceFingerprint } =
  await import("../app/services/catalog-review/engine");
const { applyProposal, undoProposal } =
  await import("../app/services/catalog-review/write.server");
const { reviewProposal, loadReview } =
  await import("../app/services/catalog-review/store.server");
const shop = "write.myshopify.com";
const productId = "gid://shopify/Product/1";
const variantId = "gid://shopify/ProductVariant/2";
let value = "115",
  digest = "original",
  scope = true,
  mutations = 0;
let mode = "ok",
  variant = false;
let onMutation: (() => Promise<void>) | undefined;
const meta = () => ({
  id: "gid://shopify/Metafield/3",
  namespace: "agent_ready",
  key: "voltage",
  type: "number_decimal",
  value,
  compareDigest: digest,
});
const source = () => ({
  id: productId,
  title: "Cooler",
  description: "Electrical: 208V.",
  updatedAt: "2026-11-06",
  metafields: {
    voltage: variant ? null : { value, type: "number_decimal" },
    phase: null,
    btu: null,
  },
  variants: [
    {
      id: variantId,
      title: "Default",
      selectedOptions: [],
      metafields: {
        voltage: variant ? { value, type: "number_decimal" } : null,
        phase: null,
        btu: null,
      },
    },
  ],
  moreVariants: false,
});
const admin = {
  graphql: async (
    query: string,
    options: { variables: Record<string, unknown>; tries?: number },
  ) => {
    if (query.includes("mutation")) {
      mutations++;
      assert.equal(options.tries, 1);
      await onMutation?.();
      if (mode === "timeout") throw new Error("connection lost");
      const input = (
        options.variables.metafields as Record<string, unknown>[]
      )[0];
      assert.equal(input.ownerId, variant ? variantId : productId);
      assert.equal(input.namespace, "agent_ready");
      assert.equal(input.key, "voltage");
      assert.ok(Object.hasOwn(input, "compareDigest"));
      if (mode === "conflict" || input.compareDigest !== digest)
        return response({
          metafieldsSet: {
            metafields: [],
            userErrors: [
              {
                code: "INVALID_COMPARE_DIGEST",
                message: "changed",
                field: ["metafields", "0"],
              },
            ],
          },
        });
      value = String(input.value);
      if (mode === "decimal_format" && !value.includes(".")) value += ".0";
      digest = "written-" + mutations;
      if (mode === "malformed")
        return response({ metafieldsSet: { metafields: [], userErrors: [] } });
      return response({
        metafieldsSet: { metafields: [meta()], userErrors: [] },
      });
    }
    if (query.includes("CatalogWriteTarget"))
      return response({
        shop: {
          myshopifyDomain: mode === "wrong_shop" ? "other.myshopify.com" : shop,
        },
        currentAppInstallation: {
          accessScopes: scope ? [{ handle: "write_products" }] : [],
        },
        node: {
          id:
            mode === "wrong_owner"
              ? "gid://shopify/Product/999"
              : variant
                ? variantId
                : productId,
          __typename: variant ? "ProductVariant" : "Product",
          ...(variant ? { product: { id: productId } } : {}),
          metafield: mode === "missing" ? null : meta(),
        },
      });
    const p = source();
    return response({
      shop: { myshopifyDomain: shop },
      nodes: [
        {
          ...p,
          voltage: p.metafields.voltage,
          phase: null,
          btu: null,
          variants: {
            nodes: p.variants.map((v) => ({
              ...v,
              voltage: v.metafields.voltage,
              phase: null,
              btu: null,
            })),
            pageInfo: { hasNextPage: false },
          },
        },
      ],
    });
  },
};
function response(data: unknown) {
  return { ok: true, json: async () => ({ data }) };
}
async function setup(status = "approved", useVariant = false) {
  process.env.NODE_ENV = "development";
  process.env.QA_CATALOG_WRITES_ENABLED = "1";
  process.env.QA_CATALOG_WRITE_SHOP = shop;
  value = "115";
  digest = "original";
  scope = true;
  mode = "ok";
  variant = useVariant;
  onMutation = undefined;
  await db.qASettings.upsert({
    where: { shop },
    create: { shop },
    update: { installed: true },
  });
  const p = {
    productId,
    productTitle: "Cooler",
    variantId: useVariant ? variantId : null,
    variantTitle: useVariant ? "Default" : null,
    field: "voltage",
    namespace: "agent_ready",
    key: "voltage",
    type: "number_decimal",
    expectedBefore: "115",
    proposedValue: "208",
    evidence: {
      source: "store_description",
      field: "description",
      quote: "208V",
    },
    snapshotHash: sourceFingerprint(source()),
    eligible: true,
    reason: "explicit source",
  };
  const run = await db.catalogReviewRun.create({
    data: {
      shop,
      sourcesJson: JSON.stringify([source()]),
      unresolvedJson: "[]",
      budgetJson: "null",
      proposals: {
        create: {
          targetKey: productId + "/product/voltage",
          proposalJson: JSON.stringify(p),
          status,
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
test("writes are off by default and blocked in production and other shops", async () => {
  const p = await setup();
  const before = mutations;
  delete process.env.QA_CATALOG_WRITES_ENABLED;
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /disabled/);
  process.env.QA_CATALOG_WRITES_ENABLED = "1";
  process.env.NODE_ENV = "production";
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /disabled/);
  process.env.NODE_ENV = "development";
  process.env.QA_CATALOG_WRITE_SHOP = "another.myshopify.com";
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /disabled/);
  assert.equal(mutations, before);
});
test("approval, tenant, revision, current permission and source are required", async () => {
  const p = await setup("pending");
  const before = mutations;
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /approved/);
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { status: "approved" },
  });
  await assert.rejects(() => applyProposal(shop, p.id, 7, admin), /changed/);
  await assert.rejects(
    () => applyProposal(shop, "missing", 0, admin),
    /not found/,
  );
  scope = false;
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /write_products/,
  );
  scope = true;
  mode = "wrong_shop";
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /different store/,
  );
  mode = "ok";
  value = "230";
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /Source changed/,
  );
  assert.equal(mutations, before);
});
test("existing value applies with CAS and undo restores the saved original", async () => {
  const p = await setup();
  assert.equal((await applyProposal(shop, p.id, 0, admin)).status, "applied");
  assert.equal(value, "208");
  const receipt = await db.catalogReviewEvent.findFirstOrThrow({
    where: { proposalId: p.id, action: "apply_success" },
  });
  assert.equal(JSON.parse(receipt.afterJson).before.value, "115");
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  assert.equal(
    (await undoProposal(shop, p.id, row.revision, admin)).status,
    "undone",
  );
  assert.equal(value, "115");
  await assert.rejects(
    () => undoProposal(shop, p.id, row.revision, admin),
    /changed|applied/,
  );
});
test("Shopify decimal receipts can add trailing zeros", async () => {
  const p = await setup();
  mode = "decimal_format";
  assert.equal((await applyProposal(shop, p.id, 0, admin)).status, "applied");
  assert.equal(value, "208.0");
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  assert.equal(
    (await undoProposal(shop, p.id, row.revision, admin)).status,
    "undone",
  );
  assert.equal(value, "115.0");
});
test("undo preserves later merchant edits without sending a mutation", async () => {
  const p = await setup();
  await applyProposal(shop, p.id, 0, admin);
  value = "230";
  digest = "merchant-edit";
  const before = mutations;
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  await assert.rejects(
    () => undoProposal(shop, p.id, row.revision, admin),
    /changed/,
  );
  assert.equal(value, "230");
  assert.equal(mutations, before);
});
test("race at Shopify is rejected and does not claim success", async () => {
  const p = await setup();
  mode = "conflict";
  assert.equal(
    (await applyProposal(shop, p.id, 0, admin)).status,
    "write_rejected",
  );
  assert.equal(value, "115");
  assert.equal(
    await db.catalogReviewEvent.count({
      where: { proposalId: p.id, action: "apply_success" },
    }),
    0,
  );
});
test("timeouts and malformed write replies stay locked and cannot be replayed or edited", async () => {
  for (const failure of ["timeout", "malformed"]) {
    const p = await setup();
    mode = failure;
    assert.equal(
      (await applyProposal(shop, p.id, 0, admin)).status,
      "write_uncertain",
    );
    const row = await db.catalogProposal.findUniqueOrThrow({
      where: { id: p.id },
    });
    const before = mutations;
    await assert.rejects(
      () => applyProposal(shop, p.id, row.revision, admin),
      /approved/,
    );
    mode = "ok";
    await assert.rejects(
      () => reviewProposal(shop, p.id, row.revision, "reset", admin),
      /locked/,
    );
    assert.equal(mutations, before);
  }
});
test("a repeated request and review edit cannot race a write in progress", async () => {
  const p = await setup();
  onMutation = async () => {
    const row = await db.catalogProposal.findUniqueOrThrow({
      where: { id: p.id },
    });
    assert.equal(row.status, "applying");
    await assert.rejects(
      () => applyProposal(shop, p.id, row.revision, admin),
      /approved/,
    );
    await assert.rejects(
      () => reviewProposal(shop, p.id, row.revision, "reject", admin),
      /locked/,
    );
    assert.equal(
      await db.catalogReviewEvent.count({
        where: { proposalId: p.id, action: "apply_started" },
      }),
      1,
    );
  };
  assert.equal((await applyProposal(shop, p.id, 0, admin)).status, "applied");
});
test("new fields are withheld because safe conditional deletion is unavailable", async () => {
  const p = await setup();
  mode = "missing";
  const before = mutations;
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /new field/);
  assert.equal(mutations, before);
});
test("uninstalled apps and expired reviews cannot write", async () => {
  const p = await setup();
  const before = mutations;
  await db.qASettings.update({ where: { shop }, data: { installed: false } });
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /not installed/,
  );
  await db.qASettings.update({ where: { shop }, data: { installed: true } });
  await db.catalogReviewRun.update({
    where: { id: p.runId },
    data: { createdAt: new Date(Date.now() - 31 * 86400000) },
  });
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /expired/);
  assert.equal(mutations, before);
});
test("retention keeps in-flight and uncertain operations available for investigation", async () => {
  const p = await setup();
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { status: "write_uncertain" },
  });
  await db.catalogReviewRun.update({
    where: { id: p.runId },
    data: { createdAt: new Date(Date.now() - 31 * 86400000) },
  });
  assert.ok(await loadReview(shop, p.runId));
});

test("variant writes keep the exact variant owner through apply and undo", async () => {
  const p = await setup("approved", true);
  assert.equal((await applyProposal(shop, p.id, 0, admin)).status, "applied");
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  assert.equal(
    (await undoProposal(shop, p.id, row.revision, admin)).status,
    "undone",
  );
  assert.equal(value, "115");
});
test("cross-tenant proposals, unexpected owners and modified field mappings are refused", async () => {
  const p = await setup();
  const before = mutations;
  process.env.QA_CATALOG_WRITE_SHOP = "another.myshopify.com";
  await assert.rejects(
    () => applyProposal("another.myshopify.com", p.id, 0, admin),
    /not found/,
  );
  process.env.QA_CATALOG_WRITE_SHOP = shop;
  mode = "wrong_owner";
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /target does not match/,
  );
  mode = "ok";
  const detail = JSON.parse(p.proposalJson);
  detail.namespace = "specs";
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { proposalJson: JSON.stringify(detail) },
  });
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /invalid/);
  assert.equal(mutations, before);
});
test("undo CAS protects an edit made after its preflight read", async () => {
  const p = await setup();
  await applyProposal(shop, p.id, 0, admin);
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  onMutation = async () => {
    value = "230";
    digest = "new-merchant-edit";
  };
  assert.equal(
    (await undoProposal(shop, p.id, row.revision, admin)).status,
    "undo_rejected",
  );
  assert.equal(value, "230");
});
test("undo also requires current permissions and a durable original receipt", async () => {
  const p = await setup();
  await applyProposal(shop, p.id, 0, admin);
  const row = await db.catalogProposal.findUniqueOrThrow({
    where: { id: p.id },
  });
  const before = mutations;
  scope = false;
  await assert.rejects(
    () => undoProposal(shop, p.id, row.revision, admin),
    /write_products/,
  );
  scope = true;
  await db.catalogReviewEvent.deleteMany({
    where: { proposalId: p.id, action: "apply_success" },
  });
  await assert.rejects(
    () => undoProposal(shop, p.id, row.revision, admin),
    /Original Shopify value/,
  );
  assert.equal(mutations, before);
});

test("version-two native drafts cannot enter the technical writer even with a forged approved status", async () => {
  const p = await setup();
  const { draft } = await import("./fixtures/catalog-proposal-v2");
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { proposalJson: JSON.stringify(draft()) },
  });
  const before = mutations;
  await assert.rejects(() => applyProposal(shop, p.id, 0, admin), /invalid/);
  assert.equal(mutations, before);
});

test("individual v2 review approval never grants technical write permission", async () => {
  const p = await setup();
  const { draft } = await import("./fixtures/catalog-proposal-v2");
  await db.catalogProposal.update({
    where: { id: p.id },
    data: { status: "review_approved", proposalJson: JSON.stringify(draft()) },
  });
  const before = mutations;
  await assert.rejects(
    () => applyProposal(shop, p.id, 0, admin),
    /Only approved/,
  );
  assert.equal(mutations, before);
});
