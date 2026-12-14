import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const dir = mkdtempSync(join(tmpdir(), "catalog-webhook-"));
writeFileSync(join(dir, "test.db"), "");
process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
process.env.SHOPIFY_API_KEY = "webhook-test-only-key";
process.env.SHOPIFY_API_SECRET = "webhook-test-only-secret";
process.env.SHOPIFY_APP_URL = "http://localhost:3000";
process.env.QA_SCHEDULER_ENABLED = "0";
execFileSync(process.execPath, [resolve("node_modules/prisma/build/index.js"), "db", "push", "--schema", "app/db/schema.prisma", "--skip-generate"], { env: process.env, stdio: "pipe" });
const { default: db } = await import("../app/db.server");
const { action } = await import("../app/routes/webhooks.qa.change");
const shop = "webhook-a.myshopify.com", other = "webhook-b.myshopify.com";
after(async () => { await db.$disconnect(); rmSync(dir, { recursive: true, force: true }); });

function request(topic: string, valid = true) {
  const body = JSON.stringify({ id: 123, title: "Disposable test product" });
  return new Request("http://localhost:3000/webhooks/qa/change", {
    method: "POST", body,
    headers: {
      "content-type": "application/json",
      "x-shopify-topic": topic,
      "x-shopify-shop-domain": shop,
      "x-shopify-api-version": "2026-10",
      "x-shopify-webhook-id": randomUUID(),
      "x-shopify-hmac-sha256": createHmac("sha256", valid ? process.env.SHOPIFY_API_SECRET! : "invalid").update(body).digest("base64"),
    },
  });
}

test("authenticated create/update/delete webhooks invalidate only the installed source store", async () => {
  await db.qASettings.createMany({ data: [
    { shop, installed: true, scheduleEnabled: true },
    { shop: other, installed: true, scheduleEnabled: true },
  ] });
  for (const topic of ["products/create", "products/update", "products/delete"]) {
    await db.qASettings.update({ where: { shop }, data: { catalogChangedAt: null, nextRunAt: null } });
    const response = await action({ request: request(topic), params: {}, context: {} } as any);
    assert.equal(response.status, 200);
    const own = await db.qASettings.findUniqueOrThrow({ where: { shop } });
    assert.ok(own.catalogChangedAt);
    assert.ok(own.nextRunAt);
    const untouched = await db.qASettings.findUniqueOrThrow({ where: { shop: other } });
    assert.equal(untouched.catalogChangedAt, null);
    assert.equal(untouched.nextRunAt, null);
  }
  await db.qASettings.update({ where: { shop }, data: { catalogChangedAt: null } });
  await assert.rejects(() => action({ request: request("products/update", false), params: {}, context: {} } as any),
    (error: unknown) => error instanceof Response && error.status === 401);
  assert.equal((await db.qASettings.findUniqueOrThrow({ where: { shop } })).catalogChangedAt, null);
  await db.qASettings.update({ where: { shop }, data: { installed: false, nextRunAt: null } });
  await action({ request: request("products/update"), params: {}, context: {} } as any);
  const removed = await db.qASettings.findUniqueOrThrow({ where: { shop } });
  assert.equal(removed.catalogChangedAt, null);
  assert.equal(removed.nextRunAt, null);
});
