import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "agent-qa-workflow-"));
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
const { queueRun, readDashboard, disableShop, recoverInterrupted } =
  await import("../app/services/qa/store.server");
const { executeRun, queueDue } =
  await import("../app/services/qa/runner.server");
const shop = "tenant-one.myshopify.com",
  other = "tenant-two.myshopify.com";
const policy = (days = 30) => ({
  data: {
    shop: {
      myshopifyDomain: shop,
      shopPolicies: [
        {
          id: "p",
          type: "REFUND_POLICY",
          body: `You can return products within ${days} days of delivery.`,
          updatedAt: "2026-11-05",
          url: "https://" + shop + "/policies/refund-policy",
        },
      ],
    },
  },
});
const rules = (days = 30) => ({
  data: {
    returnPolicyProfiles: {
      nodes: [
        {
          id: "default",
          default: true,
          updatedAt: "2026-11-05",
          returnRules: {
            canAcceptReturns: true,
            returnWindowDays: days,
            returnWindowStartingFrom: "ITEM_DELIVERY_DATE",
            extendWindowToBusinessDay: false,
          },
        },
      ],
      pageInfo: { hasNextPage: false },
    },
  },
});
let questionsSent = 0,
  ruleDays = 30,
  limited = false,
  uninstallDuring = false;
const deps = {
  adminFor: async () => ({
    graphql: async (q: string) => ({
      ok: true,
      json: async () =>
        q.includes("AgentQAPolicyTruth") ? policy() : rules(ruleDays),
    }),
  }),
  discover: async () => ({ available: true, raw: { transport: "ok" } }),
  ask: async () => {
    questionsSent++;
    if (uninstallDuring) {
      await disableShop(shop);
      uninstallDuring = false;
    }
    return {
      status: limited ? "http_error" : "answered_unverified",
      answer: limited
        ? null
        : "The standard return window is 30 days, starting from the date of delivery.",
      raw: { fixture: true },
      elapsedMs: 1,
      rateLimited: limited,
    };
  },
  pause: async () => {},
};
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
test("integrated queue, evidence, tenant boundaries, alerts, schedule and uninstall", async () => {
  const first = await queueRun(shop),
    same = await queueRun(shop);
  assert.equal(first.id, same.id, "Repeated clicks must reuse the active run");
  await queueRun(other);
  await Promise.all([executeRun(first.id, deps), executeRun(first.id, deps)]);
  assert.equal(
    questionsSent,
    15,
    "Atomic job claim must prevent duplicate question calls",
  );
  let dashboard = await readDashboard(shop);
  assert.equal(dashboard.runs.length, 1);
  assert.equal(dashboard.runs[0].status, "complete");
  assert.equal(dashboard.runs[0].results.length, 15);
  assert.ok(dashboard.runs[0].truthJson);
  assert.ok(dashboard.runs.every((r) => r.shop === shop));
  assert.equal(
    (await readDashboard(other)).runs.length,
    1,
    "Other tenant history stays separate",
  );
  ruleDays = 14;
  const changed = await queueRun(shop);
  await executeRun(changed.id, deps);
  dashboard = await readDashboard(shop);
  assert.ok(dashboard.alerts.some((a) => a.kind === "settings_changed"));
  assert.ok(dashboard.alerts.some((a) => a.kind === "source_conflict"));
  const alertCount = dashboard.alerts.length;
  const repeated = await queueRun(shop);
  await executeRun(repeated.id, deps);
  assert.equal(
    (await readDashboard(shop)).alerts.length,
    alertCount,
    "Same unresolved issue must not create duplicate alerts",
  );
  limited = true;
  questionsSent = 0;
  const rate = await queueRun(shop);
  await executeRun(rate.id, deps);
  assert.equal(questionsSent, 1, "Stop external requests after rate limiting");
  const rateRun = await db.qARun.findUniqueOrThrow({
    where: { id: rate.id },
    include: { results: true },
  });
  assert.equal(rateRun.status, "queued");
  assert.equal(
    rateRun.results.length,
    1,
    "Unsent questions must not be represented as answers",
  );
  assert.ok(rateRun.notBefore);
  limited = false;
  await db.qARun.update({
    where: { id: rate.id },
    data: { notBefore: new Date(0) },
  });
  await executeRun(rate.id, deps);
  const now = new Date();
  await db.qASettings.update({
    where: { shop },
    data: { scheduleEnabled: true, nextRunAt: new Date(+now - 1000) },
  });
  await queueDue(now);
  const due = await db.qASettings.findUniqueOrThrow({ where: { shop } });
  assert.ok(due.activeRunId);
  assert.ok(due.nextRunAt! > now);
  await queueDue(now);
  assert.equal(
    (await db.qASettings.findUniqueOrThrow({ where: { shop } })).activeRunId,
    due.activeRunId,
    "Repeated scheduler ticks must not duplicate a due run",
  );
  await executeRun(due.activeRunId!, deps);
  const old = await db.qARun.create({
    data: {
      shop,
      status: "complete",
      createdAt: new Date(+now - 40 * 86400000),
    },
  });
  await queueDue(now);
  assert.equal(
    await db.qARun.findUnique({ where: { id: old.id } }),
    null,
    "Retention cleanup removes expired history",
  );
  const interrupted = await queueRun(shop);
  await db.qARun.update({
    where: { id: interrupted.id },
    data: {
      status: "running",
      leaseUntil: new Date(+now - 1000),
      leaseToken: "dead",
    },
  });
  await recoverInterrupted(now);
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: interrupted.id } }))
      .status,
    "error",
  );
  const flag = process.env.QA_BILLING_ENABLED;
  process.env.QA_BILLING_ENABLED = "1";
  questionsSent = 0;
  const gated = await queueRun(shop);
  await executeRun(gated.id, deps);
  assert.equal(
    questionsSent,
    0,
    "An unconfigured paid worker cannot bypass entitlement gating",
  );
  if (flag === undefined) delete process.env.QA_BILLING_ENABLED;
  else process.env.QA_BILLING_ENABLED = flag;
  ruleDays = 30;
  const changing = await queueRun(shop);
  let firstQuestion = true;
  await executeRun(changing.id, {
    ...deps,
    ask: async (...args) => {
      const response = await deps.ask();
      if (firstQuestion) {
        ruleDays = 14;
        firstQuestion = false;
      }
      return response;
    },
  });
  const unstable = await db.qARun.findUniqueOrThrow({
    where: { id: changing.id },
    include: { results: true },
  });
  assert.equal(
    JSON.parse(unstable.summaryJson!).stable,
    false,
    "A changing source must not produce a definitive pass",
  );
  assert.ok(unstable.finalTruthJson);
  assert.ok(unstable.results.every((r) => r.verdict === "needs_review"));
  uninstallDuring = true;
  const gone = await queueRun(shop);
  await executeRun(gone.id, deps);
  assert.equal(
    await db.qARun.count({ where: { shop } }),
    0,
    "An uninstall during a network request must not recreate erased history",
  );
  const stopped = await db.qASettings.findUniqueOrThrow({ where: { shop } });
  assert.equal(stopped.installed, false);
  assert.equal(stopped.scheduleEnabled, false);
  await assert.rejects(() => queueRun(shop), /uninstalled/);
  assert.equal(
    (await readDashboard(other)).runs.length,
    1,
    "Uninstall must not erase another tenant",
  );
  await disableShop(shop, true);
  assert.equal(
    await db.qASettings.findUnique({ where: { shop } }),
    null,
    "Shop redaction must remove the remaining shop configuration",
  );
});
