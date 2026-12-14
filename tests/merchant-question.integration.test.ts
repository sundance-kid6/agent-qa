import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "merchant-question-"));
writeFileSync(join(dir, "test.db"), "");
process.env.DATABASE_URL = "file:" + join(dir, "test.db");
delete process.env.QA_BILLING_ENABLED;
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
const { queueRun, queueRetest, readDashboard, disableShop } =
  await import("../app/services/qa/store.server");
const { executeRun } = await import("../app/services/qa/runner.server");
const { MERCHANT_QUESTION_TRIGGER: T } =
  await import("../app/services/qa/merchant-question");
const shop = "question-test.myshopify.com";
let sent: string[] = [];
const deps = {
  adminFor: async () => ({
    graphql: async (q: string) => ({
      ok: true,
      json: async () => {
        if (q.includes("AgentQAPolicyTruth"))
          return {
            data: {
              shop: {
                myshopifyDomain: shop,
                shopPolicies: [
                  {
                    id: "p",
                    type: "REFUND_POLICY",
                    body: "You can return products within 30 days of delivery.",
                    url: "https://" + shop + "/policies/refund-policy",
                    updatedAt: "2026-11-18",
                  },
                ],
              },
            },
          };
        return {
          data: {
            returnPolicyProfiles: {
              nodes: [
                {
                  id: "d",
                  default: true,
                  updatedAt: null,
                  returnRules: {
                    canAcceptReturns: true,
                    returnWindowDays: 30,
                    returnWindowStartingFrom: "ITEM_DELIVERY_DATE",
                    extendWindowToBusinessDay: false,
                  },
                },
              ],
              pageInfo: { hasNextPage: false },
            },
          },
        };
      },
    }),
  }),
  discover: async () => ({ available: true, raw: { fixture: true } }),
  ask: async (_shop: string, query: string) => {
    sent.push(query);
    return {
      status: "answered_unverified",
      answer: "You can return unused items within 30 days of delivery.",
      raw: { fixture: true },
      elapsedMs: 1,
      rateLimited: false,
    };
  },
  pause: async () => {},
};
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
test("custom question survives queueing, uses installed tenant and saves answer and evidence once", async () => {
  const query = "Can I return this item after opening it?";
  const run = await queueRun(shop, T, undefined, { query, topic: "returns" });
  await assert.rejects(
    () =>
      queueRun(shop, T, undefined, {
        query: "Another question?",
        topic: "other",
      }),
    /progress/,
  );
  await assert.rejects(() => queueRun(shop), /progress/);
  await Promise.all([executeRun(run.id, deps), executeRun(run.id, deps)]);
  assert.deepEqual(sent, [query]);
  const saved = await db.qARun.findUniqueOrThrow({
    where: { id: run.id },
    include: { results: true },
  });
  assert.equal(saved.status, "complete");
  assert.equal(saved.results.length, 1);
  assert.equal(saved.results[0].verdict, "needs_review");
  assert.equal(saved.results[0].question, query);
  assert.ok(saved.results[0].answer);
  assert.ok(JSON.parse(saved.results[0].evidenceJson).length);
  assert.equal(JSON.parse(saved.summaryJson!).score, null);
  assert.equal(
    (await readDashboard("other-question.myshopify.com")).runs.length,
    0,
  );
  assert.equal((await readDashboard(shop)).runs[0].results[0].question, query);
});
test("unavailable endpoint sends nothing and retains an explicit failure result", async () => {
  sent = [];
  const run = await queueRun(shop, T, undefined, {
    query: "Will this arrive tomorrow?",
    topic: "shipping",
  });
  await executeRun(run.id, {
    ...deps,
    discover: async () => ({ available: false, raw: { fixture: true } }),
  });
  assert.equal(sent.length, 0);
  const result = await db.qAResult.findFirstOrThrow({
    where: { runId: run.id },
  });
  assert.equal(result.verdict, "skipped");
  assert.equal(result.answer, null);
});
test("discovery failure preserves truth and exposes only a safe stage message", async () => {
  const run = await queueRun(shop, T, undefined, {
    query: "Can I return it?",
    topic: "returns",
  });
  await executeRun(run.id, {
    ...deps,
    discover: async () => {
      throw new Error("sensitive upstream token=DO-NOT-EXPOSE");
    },
  });
  const saved = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(saved.status, "error");
  assert.match(saved.error!, /answer service discovery/i);
  assert.doesNotMatch(saved.error!, /DO-NOT-EXPOSE|token=/);
  assert.ok(saved.truthJson);
  assert.equal(JSON.parse(saved.truthJson!).shop, shop);
});
test("saved conversation accepts follow-ups and retests without crossing stores or changing questions", async () => {
  const first = await queueRun(shop, T, undefined, {
    query: "What is the return period?",
    topic: "returns",
    conversation: { id: "untrusted" },
  });
  await executeRun(first.id, deps);
  const savedFirst = await db.qARun.findUniqueOrThrow({
    where: { id: first.id },
  });
  const initial = JSON.parse(savedFirst.requestJson!);
  assert.equal(initial.conversation.id, first.id);
  await assert.rejects(
    () =>
      queueRun(
        "stranger.myshopify.com",
        T,
        undefined,
        { query: "Can I return it?", topic: "returns" },
        undefined,
        first.id,
      ),
    /Conversation not found/,
  );
  const follow = await queueRun(
    shop,
    T,
    undefined,
    { query: "Can opened items be returned?", topic: "returns" },
    undefined,
    first.id,
  );
  await executeRun(follow.id, deps);
  const savedFollow = await db.qARun.findUniqueOrThrow({
    where: { id: follow.id },
  });
  const metadata = JSON.parse(savedFollow.requestJson!);
  assert.deepEqual(metadata.conversation, initial.conversation);
  assert.deepEqual(metadata.context, initial.context);
  assert.equal(metadata.query, "Can opened items be returned?");
  const retry = await queueRetest(shop, follow.id);
  assert.equal(retry.parentRunId, follow.id);
  assert.deepEqual(
    JSON.parse(retry.requestJson!).conversation,
    initial.conversation,
  );
  await executeRun(retry.id, deps);
  const isolated = await queueRun(shop, T, undefined, {
    query: "What is your shipping policy?",
    topic: "shipping",
  });
  assert.notEqual(JSON.parse(isolated.requestJson!).conversation.id, first.id);
  await executeRun(isolated.id, deps);
});
test("validation and uninstallation block custom tests before external calls", async () => {
  await assert.rejects(() =>
    queueRun(shop, T, undefined, { query: "x", topic: "returns" }),
  );
  await disableShop(shop);
  await assert.rejects(
    () =>
      queueRun(shop, T, undefined, {
        query: "Can I return this?",
        topic: "returns",
      }),
    /uninstalled/,
  );
  assert.equal(await db.qARun.count({ where: { shop } }), 0);
});
