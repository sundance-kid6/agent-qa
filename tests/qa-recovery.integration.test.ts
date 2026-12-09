import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "qa-recovery-"));
writeFileSync(join(dir, "recovery.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "recovery.db");
execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "db", "push", "--schema", "app/db/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
const { default: db } = await import("../app/db.server");
const { queueRun, stopQaRun, recoverInterrupted, ownsRun } = await import("../app/services/qa/store.server");
const { executeRun, drainQueue } = await import("../app/services/qa/runner.server");
after(async () => {
  if (global.qaCatalogWakeTimer) clearTimeout(global.qaCatalogWakeTimer);
  await global.qaDraining;
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
function depsFor(shop: string) {
  return {
    adminFor: async () => ({ graphql: async () => ({ ok: true, json: async () => ({ data: { shop: { myshopifyDomain: shop, shopPolicies: [] }, returnPolicyProfiles: { nodes: [], pageInfo: { hasNextPage: false } } } }) }) }),
    discover: async () => ({ available: true, raw: { transport: "ok" } }),
    ask: async () => ({ status: "answered_unverified", answer: "Please review our store policy.", raw: {}, elapsedMs: 1, rateLimited: false }),
    pause: async () => {},
  };
}
test("Stop preserves saved answers and fences an in-flight worker; stale forms cannot stop a new run", async () => {
  const shop = "stop-recovery.myshopify.com";
  const first = await queueRun(shop);
  let calls = 0;
  await executeRun(first.id, { ...depsFor(shop), ask: async () => {
    calls++;
    if (calls === 2) assert.equal(await stopQaRun(shop, first.id), true);
    return depsFor(shop).ask();
  } });
  const stopped = await db.qARun.findUniqueOrThrow({ where: { id: first.id }, include: { results: true } });
  assert.equal(stopped.status, "error");
  assert.equal(stopped.results.length, 1);
  assert.equal(stopped.leaseToken, null);
  assert.equal(stopped.leaseUntil, null);
  assert.equal(stopped.notBefore, null);
  assert.equal(calls, 2, "No more requests after cancellation; the in-flight answer is not saved");
  const second = await queueRun(shop);
  assert.notEqual(second.id, first.id);
  assert.equal(await stopQaRun(shop, first.id), false);
  assert.equal((await db.qASettings.findUniqueOrThrow({ where: { shop } })).activeRunId, second.id);
  await executeRun(second.id, depsFor(shop));
  assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: second.id } })).status, "complete");
});
test("Stop cannot cancel another store or catalog work", async () => {
  const shop = "stop-isolation.myshopify.com";
  const other = "stop-other.myshopify.com";
  const foreign = await queueRun(other);
  assert.equal(await stopQaRun(shop, foreign.id), false);
  const catalog = await queueRun(shop, "catalog_coverage");
  assert.equal(await stopQaRun(shop, catalog.id), false);
  assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: catalog.id } })).status, "queued");
  await assert.rejects(stopQaRun(shop, ""), /Refresh/);
  // Fixtures must not be picked up by the global queue wakeup test below.
  await db.qARun.updateMany({ where: { id: { in: [foreign.id, catalog.id] } }, data: { status: "error" } });
});
test("a queued policy run wakes itself after cooldown without a dashboard refresh", async () => {
  const shop = "cooldown-recovery.myshopify.com";
  const run = await queueRun(shop);
  let limited = true, calls = 0;
  const deps = { ...depsFor(shop), ask: async () => {
    calls++;
    if (limited && calls === 2) return { status: "http_error", answer: null, raw: { httpStatus: 429, headers: { "retry-after": "1" } }, elapsedMs: 1, rateLimited: true };
    return depsFor(shop).ask();
  } };
  await drainQueue(deps);
  assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status, "queued");
  assert.ok(global.qaCatalogWakeTimer, "Policy retries must have a scheduled wakeup");
  limited = false;
  const deadline = Date.now() + 6000;
  let status = "queued";
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 30));
    status = (await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status;
    if (status === "complete") break;
  }
  assert.equal(status, "complete");
  assert.equal(calls, 16, "The one successful answer before cooldown must not be repeated");
  assert.equal(await db.qAResult.count({ where: { runId: run.id } }), 15);
});
test("restart recovery releases an expired lease without resending old questions", async () => {
  const shop = "restart-recovery.myshopify.com";
  const run = await queueRun(shop);
  await db.qARun.update({ where: { id: run.id }, data: { status: "running", leaseToken: "old-worker", leaseUntil: new Date(Date.now() - 1000) } });
  await recoverInterrupted(new Date(), shop);
  assert.equal(await ownsRun(run.id, shop, "old-worker"), false);
  assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status, "error");
  const next = await queueRun(shop);
  assert.notEqual(next.id, run.id);
  await executeRun(next.id, depsFor(shop));
  assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: next.id } })).status, "complete");
});
