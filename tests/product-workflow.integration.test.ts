import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { body } from "./fixtures/product-body";
import replies from "./fixtures/product-model-replies.json";
const dir = mkdtempSync(join(tmpdir(), "product-workflow-"));
writeFileSync(join(dir, "test.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "test.db");
process.env.QA_PRODUCT_DEMO_ENABLED = "1";
process.env.QA_PRODUCT_DEMO_SHOP = "demo.myshopify.com";
process.env.QA_BILLING_ENABLED = "0";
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
const { queueRun, disableShop, readDashboard } =
  await import("../app/services/qa/store.server");
const { executeRun } = await import("../app/services/qa/runner.server");
const shop = "demo.myshopify.com";
let calls = 0,
  reads = 0,
  drift = false,
  unavailable = false,
  uninstall = false,
  changedFixture = false;
const deps = {
  adminFor: async () => ({
    graphql: async () => {
      reads++;
      const b = body(shop);
      if (changedFixture || (drift && reads % 2 === 0))
        b.data.products.nodes[0].variants.nodes[0].price = "1.00";
      return { ok: true, json: async () => b };
    },
  }),
  productAsk: async () => {
    const index = calls++ % 5;
    if (uninstall) {
      await disableShop(shop);
      uninstall = false;
    }
    if (unavailable) throw new Error("Service down");
    return {
      answer: replies[index] as any,
      raw: { fixture: true },
      elapsedMs: 1,
    };
  },
};
test("integrated product queue preserves evidence, isolation, errors, drift and policy separation", async () => {
  const run = await queueRun(shop, "product_demo");
  assert.equal((await queueRun(shop, "product_demo")).id, run.id);
  await Promise.all([executeRun(run.id, deps), executeRun(run.id, deps)]);
  let saved = await db.qARun.findUniqueOrThrow({
    where: { id: run.id },
    include: { results: true },
  });
  assert.equal(calls, 5);
  assert.equal(saved.results.length, 5);
  assert.equal(saved.status, "complete");
  assert.equal(JSON.parse(saved.summaryJson!).passed, 5);
  assert.equal(
    JSON.parse(
      saved.results.find((r) => r.questionId === "PRODUCT-BASE-01")!.rawJson,
    ).rawAnswer.status,
    "insufficient_evidence",
  );
  assert.equal(
    JSON.parse(
      saved.results.find((r) => r.questionId === "PRODUCT-BASE-01")!.answer!,
    ).matches.length,
    2,
  );
  assert.equal((await readDashboard("other.myshopify.com")).runs.length, 0);
  changedFixture = true;
  calls = 0;
  reads = 0;
  const changed = await queueRun(shop, "product_demo");
  await executeRun(changed.id, deps);
  saved = await db.qARun.findUniqueOrThrow({
    where: { id: changed.id },
    include: { results: true },
  });
  assert.equal(JSON.parse(saved.summaryJson!).needsReview, 5);
  changedFixture = false;
  drift = true;
  calls = 0;
  reads = 0;
  const moving = await queueRun(shop, "product_demo");
  await executeRun(moving.id, deps);
  saved = await db.qARun.findUniqueOrThrow({
    where: { id: moving.id },
    include: { results: true },
  });
  assert.equal(JSON.parse(saved.summaryJson!).stable, false);
  assert.equal(JSON.parse(saved.summaryJson!).passed, 0);
  drift = false;
  unavailable = true;
  calls = 0;
  reads = 0;
  const failed = await queueRun(shop, "product_demo");
  await executeRun(failed.id, deps);
  saved = await db.qARun.findUniqueOrThrow({
    where: { id: failed.id },
    include: { results: true },
  });
  assert.equal(calls, 1);
  assert.equal(saved.results.filter((r) => r.verdict === "skipped").length, 4);
  assert.equal(JSON.parse(saved.summaryJson!).errors, 5);
  unavailable = false;
  const foreign = await queueRun("other.myshopify.com", "product_demo");
  calls = 0;
  await executeRun(foreign.id, deps);
  assert.equal(calls, 0);
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: foreign.id } })).status,
    "error",
  );
  calls = 0;
  uninstall = true;
  const erased = await queueRun(shop, "product_demo");
  await executeRun(erased.id, deps);
  assert.equal(await db.qARun.count({ where: { shop } }), 0);
  assert.equal(await db.qAResult.count({ where: { runId: erased.id } }), 0);
});
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
