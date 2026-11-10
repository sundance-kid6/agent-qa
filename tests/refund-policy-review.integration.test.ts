import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "refund-policy-review-"));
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
const { readRefundPolicy, saveRefundPolicyDecision } =
  await import("../app/services/qa/refund-policy-review.server");
const { disableShop } = await import("../app/services/qa/store.server");

after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

test("refund policy review is shop-scoped, checks the saved revision and clears approval when edited", async () => {
  const shop = "refund-draft.myshopify.com";
  const reader = {
    async graphql(query: string) {
      assert.match(query, /query RefundPolicyDraftSource/);
      return {
        ok: true,
        json: async () => ({
          data: {
            shop: {
              myshopifyDomain: shop,
              shopPolicies: [
                {
                  id: "refund",
                  type: "REFUND_POLICY",
                  body: "<p>Return in 14 days.</p>",
                  updatedAt: "2026-11-09",
                },
              ],
            },
          },
        }),
      };
    },
  };
  await assert.rejects(
    () => readRefundPolicy(reader, "other.myshopify.com"),
    /could not be verified/,
  );
  const source = await readRefundPolicy(reader, shop);
  assert.match(source.body, /14 days/);
  await db.qASettings.create({ data: { shop } });
  await saveRefundPolicyDecision(shop, "", source, {
    intent: "save",
    proposedText: "Return in 30 days.",
  });
  const draft = await db.refundPolicyDraft.findUniqueOrThrow({
    where: { shop },
  });
  await assert.rejects(
    () =>
      saveRefundPolicyDecision(shop, "", source, { intent: "approve" }),
    /draft changed/,
  );
  await assert.rejects(
    () =>
      saveRefundPolicyDecision(shop, draft.revision, { ...source, hash: "changed" }, {
        intent: "approve",
      }),
    /policy changed/,
  );
  await saveRefundPolicyDecision(shop, draft.revision, source, {
    intent: "approve",
  });
  const approved = await db.refundPolicyDraft.findUniqueOrThrow({
    where: { shop },
  });
  assert.ok(approved.approvedAt);
  assert.equal(approved.originalBody, source.body);
  await saveRefundPolicyDecision(shop, approved.revision, source, {
    intent: "save",
    proposedText: "Return in 21 days.",
  });
  const edited = await db.refundPolicyDraft.findUniqueOrThrow({
    where: { shop },
  });
  assert.equal(edited.approvedAt, null);
  assert.equal(edited.originalBody, null);
  await disableShop(shop);
  assert.equal(await db.refundPolicyDraft.count({ where: { shop } }), 0);
  await assert.rejects(
    () =>
      saveRefundPolicyDecision(shop, "", source, {
        intent: "save",
        proposedText: "Return in 21 days.",
      }),
    /verify installation/,
  );
});
