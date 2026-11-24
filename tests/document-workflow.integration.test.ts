import "dotenv/config";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
let dir: string | undefined;
if (!process.env.DATABASE_URL?.startsWith("postgres")) {
  dir = mkdtempSync(join(tmpdir(), "documents-"));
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
}
const { default: db } = await import("../app/db.server");
await db.qADocumentQuestion.deleteMany({});
await db.qADocumentPage.deleteMany({});
await db.qADocumentFact.deleteMany({});
await db.qADocument.deleteMany({});
await db.qADocumentUsage.deleteMany({});
await db.qASettings.deleteMany({});
const store = await import("../app/services/documents/store.server");
const { disableShop } = await import("../app/services/qa/store.server");
const record = {
  method: "pdf_text" as const,
  model: "test-provider",
  extraction: {
    pages: [
      {
        page: 1,
        text: "Model FREEZER-A: 115 V, single phase.",
        readable: true,
      },
    ],
    facts: [
      {
        sku: "FREEZER-A",
        field: "voltage" as const,
        value: "115",
        unit: "V",
        page: 1,
        quote: "Model FREEZER-A: 115 V",
      },
    ],
    warnings: [],
  },
};
const source = Buffer.from("%PDF-1.4 test fixture");
const providers = {
  extract: async () => record,
  answer: async () => ({
    answer: "This model uses 115 V.",
    status: "answered",
    verdict: "correct",
    evidence: [{ page: 1, quote: "Model FREEZER-A: 115 V" }],
  }),
};
after(async () => {
  await db.$disconnect();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
test("upload, review, question and same-thread retest remain scoped and preserve evidence", async () => {
  const shop = "document-flow.myshopify.com";
  const d = await store.uploadDocument(
    shop,
    "../spec.pdf",
    "application/pdf",
    source,
  );
  assert.equal(d.fileName, "spec.pdf");
  await assert.rejects(
    store.queueDocumentQuestion(
      shop,
      d.id,
      "Does it run on 115 V?",
      "FREEZER-A",
    ),
    /Review/,
  );
  await store.processDocumentWork(shop, providers);
  const [ready] = await store.documentDashboard(shop);
  assert.equal(ready.status, "ready");
  assert.equal(await db.qADocumentPage.count({ where: { documentId: d.id } }), 1);
  assert.equal(await db.qADocumentFact.count({ where: { documentId: d.id } }), 1);
  await assert.rejects(
    store.reviewDocument("other.myshopify.com", d.id, ready.revision),
  );
  await store.reviewDocument(shop, d.id, ready.revision);
  await assert.rejects(
    store.queueDocumentQuestion(shop, d.id, "Does it run on 115 V?", "OTHER"),
    /exact model/,
  );
  const q = await store.queueDocumentQuestion(
    shop,
    d.id,
    "Does it run on 115 V?",
    "FREEZER-A",
  );
  await assert.rejects(
    store.queueDocumentQuestion(
      shop,
      d.id,
      "Does it run on 115 V?",
      "FREEZER-A",
    ),
    /Wait/,
  );
  await store.processDocumentWork(shop, providers);
  const saved = await db.qADocumentQuestion.findUniqueOrThrow({
    where: { id: q.id },
  });
  assert.equal(saved.status, "complete");
  assert.deepEqual(JSON.parse(saved.resultJson!).source, record);
  await assert.rejects(
    store.queueDocumentQuestion(
      shop,
      d.id,
      "A different question?",
      "FREEZER-A",
      q.id,
    ),
    /same saved/,
  );
  const retest = await store.queueDocumentQuestion(
    shop,
    d.id,
    q.question,
    q.sku,
    q.id,
  );
  await store.processDocumentWork(shop, providers);
  assert.equal(retest.parentId, q.id);
  assert.equal((await store.documentDashboard(shop))[0].questions.length, 2);
  assert.equal(
    (await store.documentDashboard("other.myshopify.com")).length,
    0,
  );
  await store.deleteDocument("other.myshopify.com", d.id);
  assert.equal(await db.qADocument.count({ where: { id: d.id } }), 1);
  await store.deleteDocument(shop, d.id);
  assert.equal(
    await db.qADocumentQuestion.count({ where: { documentId: d.id } }),
    0,
  );
  assert.equal(await db.qADocumentPage.count({ where: { documentId: d.id } }), 0);
  assert.equal(await db.qADocumentFact.count({ where: { documentId: d.id } }), 0);
});
test("uninstall during extraction cannot resurrect documents or chats", async () => {
  const shop = "deleted-doc.myshopify.com",
    d = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  await store.processDocumentWork(shop, {
    ...providers,
    extract: async () => {
      await disableShop(shop);
      return record;
    },
  });
  assert.equal(await db.qADocument.count({ where: { id: d.id } }), 0);
  await assert.rejects(
    store.uploadDocument(shop, "spec.pdf", "application/pdf", source),
    /installed app/,
  );
});
test("expiry removes originals, facts and conversations; paid failures do not replay", async () => {
  const shop = "expiry-doc.myshopify.com",
    d = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  let calls = 0;
  const failing = {
    ...providers,
    extract: async () => {
      calls++;
      throw new Error("secret upstream error");
    },
  };
  await store.processDocumentWork(shop, failing);
  await store.processDocumentWork(shop, failing);
  assert.equal(calls, 1);
  assert.doesNotMatch(
    (await db.qADocument.findUniqueOrThrow({ where: { id: d.id } })).errorCode!,
    /secret/,
  );
  await db.qADocument.update({
    where: { id: d.id },
    data: { expiresAt: new Date(0) },
  });
  await store.purgeDocuments();
  assert.equal(await db.qADocument.count({ where: { id: d.id } }), 0);
});
test("daily upload quota remains after deletion and expired leases require explicit retry", async () => {
  const shop = "quota-doc.myshopify.com";
  for (let i = 0; i < 5; i++) {
    const d = await store.uploadDocument(
      shop,
      "spec.pdf",
      "application/pdf",
      source,
    );
    await store.deleteDocument(shop, d.id);
  }
  await assert.rejects(
    store.uploadDocument(shop, "spec.pdf", "application/pdf", source),
    /allowance/,
  );
  const s = "lease-doc.myshopify.com",
    d = await store.uploadDocument(s, "spec.pdf", "application/pdf", source);
  await db.qADocument.update({
    where: { id: d.id },
    data: { status: "processing", leaseUntil: new Date(0) },
  });
  let called = false;
  await store.processDocumentWork(s, {
    ...providers,
    extract: async () => {
      called = true;
      return record;
    },
  });
  assert.equal(called, false);
  assert.equal(
    (await db.qADocument.findUniqueOrThrow({ where: { id: d.id } })).status,
    "failed",
  );
});
test("replacement keeps earlier evidence and retests against the new reviewed source", async () => {
  const shop = "replace-doc.myshopify.com",
    d = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  await store.processDocumentWork(shop, providers);
  let doc = await db.qADocument.findUniqueOrThrow({ where: { id: d.id } });
  await store.reviewDocument(shop, d.id, doc.revision);
  const first = await store.queueDocumentQuestion(
    shop,
    d.id,
    "Does it run on 115 V?",
    "FREEZER-A",
  );
  await store.processDocumentWork(shop, providers);
  await store.uploadDocument(
    shop,
    "updated.pdf",
    "application/pdf",
    source,
    d.id,
  );
  await assert.rejects(
    store.queueDocumentQuestion(
      shop,
      d.id,
      first.question,
      first.sku,
      first.id,
    ),
    /Review/,
  );
  const updated = structuredClone(record);
  updated.extraction.pages[0].text = "Model FREEZER-A: 208 V, single phase.";
  updated.extraction.facts[0].value = "208";
  updated.extraction.facts[0].quote = "Model FREEZER-A: 208 V";
  await store.processDocumentWork(shop, {
    ...providers,
    extract: async () => updated,
  });
  doc = await db.qADocument.findUniqueOrThrow({ where: { id: d.id } });
  await store.reviewDocument(shop, d.id, doc.revision);
  const next = await store.queueDocumentQuestion(
    shop,
    d.id,
    first.question,
    first.sku,
    first.id,
  );
  await store.processDocumentWork(shop, {
    ...providers,
    answer: async () => ({
      answer: "No, this model uses 208 V.",
      verdict: "correct",
      evidence: [{ page: 1, quote: "Model FREEZER-A: 208 V" }],
    }),
  });
  const old = JSON.parse(
    (await db.qADocumentQuestion.findUniqueOrThrow({ where: { id: first.id } }))
      .resultJson!,
  );
  const latest = JSON.parse(
    (await db.qADocumentQuestion.findUniqueOrThrow({ where: { id: next.id } }))
      .resultJson!,
  );
  assert.equal(old.source.extraction.facts[0].value, "115");
  assert.equal(latest.source.extraction.facts[0].value, "208");
  assert.ok(next.sourceRevision > first.sourceRevision);
});
test("delete during an answer does not resurrect its saved question", async () => {
  const shop = "answer-delete.myshopify.com",
    d = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  await store.processDocumentWork(shop, providers);
  await store.reviewDocument(shop, d.id, 1);
  await store.queueDocumentQuestion(
    shop,
    d.id,
    "Does it run on 115 V?",
    "FREEZER-A",
  );
  await store.processDocumentWork(shop, {
    ...providers,
    answer: async () => {
      await store.deleteDocument(shop, d.id);
      return { answer: "115 V", verdict: "correct" };
    },
  });
  assert.equal(
    await db.qADocumentQuestion.count({ where: { documentId: d.id } }),
    0,
  );
});

test("extraction failure stores an actionable category and logs no raw exception", async () => {
  const { DocumentProcessingError } = await import("../app/services/documents/errors");
  const shop = "diagnostic-doc.myshopify.com";
  const doc = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  const logs: unknown[][] = [];
  const original = console.error;
  console.error = (...args) => { logs.push(args); };
  try {
    await store.processDocumentWork(shop, {
      ...providers,
      extract: async () => { throw new DocumentProcessingError("ai_rate_limit", 429); },
    });
  } finally { console.error = original; }
  const saved = await db.qADocument.findUniqueOrThrow({ where: { id: doc.id } });
  assert.equal(saved.status, "failed");
  assert.match(saved.errorCode!, /\[ai_rate_limit\].*usage or rate limit/);
  assert.deepEqual(logs, [["document_extraction_failed", { documentId: doc.id, code: "ai_rate_limit", httpStatus: 429 }]]);
});

test("answer failure preserves a safe diagnostic without exposing provider details", async () => {
  const { DocumentProcessingError } = await import("../app/services/documents/errors");
  const shop = "answer-diagnostic.myshopify.com";
  const doc = await store.uploadDocument(shop, "spec.pdf", "application/pdf", source);
  await store.processDocumentWork(shop, providers);
  await store.reviewDocument(shop, doc.id, 1);
  const question = await store.queueDocumentQuestion(shop, doc.id, "Does it run on 115 V?", "FREEZER-A");
  const logs: unknown[][] = [];
  const original = console.error;
  console.error = (...args) => { logs.push(args); };
  try {
    await store.processDocumentWork(shop, {
      ...providers,
      answer: async () => { throw new DocumentProcessingError("ai_rate_limit", 429); },
    });
  } finally { console.error = original; }
  const saved = await db.qADocumentQuestion.findUniqueOrThrow({ where: { id: question.id } });
  const result = JSON.parse(saved.resultJson!);
  assert.equal(saved.status, "failed");
  assert.equal(result.failureCode, "ai_rate_limit");
  assert.match(result.error, /usage or rate limit/);
  assert.deepEqual(logs, [["document_answer_failed", { questionId: question.id, code: "ai_rate_limit", httpStatus: 429 }]]);
});


test("whole-document questions and retests work with readable policy text and no product facts", async () => {
  const shop = "policy-document.myshopify.com";
  const doc = await store.uploadDocument(shop, "policy.pdf", "application/pdf", source);
  const policy = { ...record, extraction: { pages: [{ page: 1, text: "Returns accepted within 14 days. Buyer pays return shipping.", readable: true }], facts: [], warnings: [] } };
  const policyProviders = { extract: async () => policy, answer: async (question: string, sku: string) => {
    assert.equal(sku, "");
    return { answer: "Buyer pays return shipping.", status: "answered", evidence: [{ page: 1, quote: "Buyer pays return shipping." }] };
  } };
  await store.processDocumentWork(shop, policyProviders);
  const ready = (await store.documentDashboard(shop))[0];
  await store.reviewDocument(shop, doc.id, ready.revision);
  const q = await store.queueDocumentQuestion(shop, doc.id, "Who pays return shipping?", "");
  await store.processDocumentWork(shop, policyProviders);
  const retest = await store.queueDocumentQuestion(shop, doc.id, q.question, "", q.id);
  await store.processDocumentWork(shop, policyProviders);
  assert.equal(retest.parentId, q.id);
  const saved = (await store.documentDashboard(shop))[0];
  assert.equal(saved.questions.length, 2);
  assert.ok(saved.questions.every(q => q.status === "complete"));
});
