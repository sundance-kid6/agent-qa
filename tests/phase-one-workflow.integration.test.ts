import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(), "guided-policy-"));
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
const { queueRun, queueRetest } =
  await import("../app/services/qa/store.server");
const { executeRun } = await import("../app/services/qa/runner.server");
const shop = "guided.myshopify.com";
let calls: string[] = [],
  limit = true;
const admin = {
  graphql: async (q: string) => ({
    ok: true,
    json: async () =>
      q.includes("AgentQAPolicyTruth")
        ? {
            data: {
              shop: {
                myshopifyDomain: shop,
                shopPolicies: [
                  {
                    id: "p",
                    type: "REFUND_POLICY",
                    body: "You can return products within 14 days of delivery.",
                    url: "https://guided.myshopify.com/policies/refund-policy",
                    updatedAt: "2026-11-18",
                  },
                ],
              },
            },
          }
        : {
            data: {
              returnPolicyProfiles: {
                nodes: [
                  {
                    id: "d",
                    default: true,
                    updatedAt: null,
                    returnRules: {
                      canAcceptReturns: true,
                      returnWindowDays: 14,
                      returnWindowStartingFrom: "ITEM_DELIVERY_DATE",
                      extendWindowToBusinessDay: false,
                    },
                  },
                ],
                pageInfo: { hasNextPage: false },
              },
            },
          },
  }),
};
const deps = {
  adminFor: async () => admin,
  discover: async () => ({ available: true, raw: { transport: "ok" } }),
  questions: [
    { id: "returns-standard", query: "What is your return window?" },
    { id: "returns-start-origin", query: "When does the return window start?" },
  ],
  pause: async () => {},
  ask: async (_s: string, q: string) => {
    calls.push(q);
    if (calls.length === 2 && limit)
      return {
        status: "http_error",
        answer: null,
        raw: { httpStatus: 429, headers: { "retry-after": "415" } },
        elapsedMs: 1,
        rateLimited: true,
      };
    return {
      status: "answered_unverified",
      answer:
        "The standard return window is 14 days, starting from the date of delivery.",
      raw: { fixture: true },
      elapsedMs: 1,
      rateLimited: false,
    };
  },
};
after(async () => {
  await db.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
test("throttled test waits durably and resumes only the unanswered question", async () => {
  const run = await queueRun(shop);
  await executeRun(run.id, deps);
  let saved = await db.qARun.findUniqueOrThrow({
    where: { id: run.id },
    include: { results: true },
  });
  assert.equal(saved.status, "queued");
  assert.ok(saved.notBefore && saved.notBefore.getTime() > Date.now());
  assert.equal(saved.results.length, 2);
  assert.equal(saved.results.filter((r) => r.answer).length, 1);
  await executeRun(run.id, deps);
  assert.equal(calls.length, 2, "cooldown must prevent another upstream call");
  await db.qARun.update({
    where: { id: run.id },
    data: { notBefore: new Date(0) },
  });
  limit = false;
  await executeRun(run.id, deps);
  saved = await db.qARun.findUniqueOrThrow({
    where: { id: run.id },
    include: { results: true },
  });
  assert.equal(saved.status, "complete");
  assert.equal(saved.results.length, 2);
  assert.equal(saved.results.filter((r) => r.answer).length, 2);
  assert.deepEqual(calls, [
    deps.questions[0].query,
    deps.questions[1].query,
    deps.questions[1].query,
  ]);
  const retried = saved.results.find(
    (r) => r.questionId === deps.questions[1].id,
  )!;
  assert.equal(JSON.parse(retried.rawJson).attempts[0].httpStatus, 429);
});
test("test again links its parent, preserves the exact question set, rejects another tenant", async () => {
  const old = await db.qARun.findFirstOrThrow({
    where: { shop, status: "complete" },
  });
  await assert.rejects(() => queueRetest("other.myshopify.com", old.id));
  const next = await queueRetest(shop, old.id);
  assert.equal(next.parentRunId, old.id);
  assert.deepEqual(JSON.parse(next.requestJson!).questions, deps.questions);
});
test("manual correction walkthrough persists wrong then correct with matching context", async () => {
  const first = await db.qARun.findFirstOrThrow({
    where: { shop, status: "queued", parentRunId: { not: null } },
  });
  const request = JSON.parse(first.requestJson!);
  const common = { ...deps, questions: request.questions };
  await executeRun(first.id, {
    ...common,
    ask: async () => ({
      status: "answered_unverified" as const,
      answer: "The return window is 30 days from delivery.",
      raw: { fixture: true },
      elapsedMs: 1,
      rateLimited: false,
    }),
  });
  const before = await db.qARun.findUniqueOrThrow({
    where: { id: first.id },
    include: { results: true },
  });
  assert.equal(
    before.results.find((r) => r.questionId === "returns-standard")!.verdict,
    "wrong",
  );
  const retest = await queueRetest(shop, first.id);
  await executeRun(retest.id, common);
  const after = await db.qARun.findUniqueOrThrow({
    where: { id: retest.id },
    include: { results: true },
  });
  assert.equal(
    after.results.find((r) => r.questionId === "returns-standard")!.verdict,
    "correct",
  );
  assert.equal(after.parentRunId, first.id);
  assert.deepEqual(
    JSON.parse(after.requestJson!).context,
    JSON.parse(before.requestJson!).context,
  );
  const proof = JSON.parse(after.results[0].rawJson).assessment;
  assert.ok(proof.expectedAnswer.includes("14"));
  assert.equal(
    proof.settingsUrl,
    "https://admin.shopify.com/store/guided/settings/legal",
  );
});
