import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
const directory = mkdtempSync(join(tmpdir(), "library-qa-"));
writeFileSync(join(directory, "test.db"), "");
process.env.DATABASE_URL = "file:" + join(directory, "test.db");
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
const store = await import("../app/services/documents/store.server");
const lib = await import("../app/services/documents/library.server");
const { disableShop } = await import("../app/services/qa/store.server");
async function source(
  shop: string,
  name: string,
  text: string,
  reviewed = true,
) {
  const extraction = {
    method: "pdf_text",
    model: "test",
    extraction: {
      pages: [{ page: 1, text, readable: true }],
      models: [],
      facts: [],
      warnings: [],
    },
  };
  return db.qADocument.create({
    data: {
      shop,
      fileName: name,
      mimeType: "application/pdf",
      bytes: Buffer.from("%PDF-test"),
      sha256: name,
      status: "ready",
      revision: 1,
      sourceReviewedAt: reviewed ? new Date() : null,
      extractionJson: JSON.stringify(extraction),
      expiresAt: new Date(Date.now() + 86400000),
    },
  });
}
after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});
test("multi-file upload validates the entire batch and rolls back its quota on failure", async () => {
  const shop = "batch.myshopify.com";
  const files = Array.from({ length: 4 }, (_, i) => ({
    name: `source-${i}.pdf`,
    mime: "application/pdf",
    bytes: Buffer.from("%PDF-test"),
  }));
  const saved = await store.uploadDocuments(shop, files);
  assert.equal(saved.length, 4);
  await assert.rejects(
    store.uploadDocuments(shop, [files[0], files[1]]),
    /allowance/,
  );
  assert.equal(await db.qADocument.count({ where: { shop } }), 4);
  assert.equal(
    (await db.qADocumentUsage.findFirstOrThrow({ where: { shop } })).uploads,
    4,
  );
  const badShop = "invalid-batch.myshopify.com";
  await assert.rejects(
    store.uploadDocuments(badShop, [
      files[0],
      { ...files[1], bytes: Buffer.from("not a PDF") },
    ]),
    /contents/,
  );
  assert.equal(await db.qADocument.count({ where: { shop: badShop } }), 0);
  await assert.rejects(
    store.uploadDocuments(badShop, Array(6).fill(files[0])),
    /1 and 5/,
  );
  await assert.rejects(
    store.uploadDocuments(badShop, [
      {
        ...files[0],
        bytes: Buffer.concat([
          Buffer.from("%PDF-"),
          Buffer.alloc(5 * 1024 * 1024),
        ]),
      },
    ]),
    /5 MB/,
  );
});
test("library questions freeze reviewed sources and preserve document/page identities across identical page numbers", async () => {
  const shop = "library-flow.myshopify.com";
  const a = await source(
    shop,
    "fridge-a.pdf",
    "FRIDGE-A uses 115 V. This is the original specification.",
  );
  const b = await source(
    shop,
    "fridge-b.pdf",
    "FRIDGE-B uses 230 V. This is the original specification.",
  );
  await source(
    shop,
    "unreviewed.pdf",
    "FRIDGE-C uses 400 V. This has not been reviewed.",
    false,
  );
  const q = await lib.queueLibraryQuestion(
    shop,
    "Compare the voltage of FRIDGE-A and FRIDGE-B.",
  );
  assert.equal(
    await db.qALibrarySource.count({ where: { questionId: q.id } }),
    2,
  );
  await assert.rejects(
    lib.queueLibraryQuestion(shop, "What voltage is this?"),
    /Wait/,
  );
  await lib.processLibraryWork(shop, async (_question, sources) => {
    assert.equal(sources.length, 2);
    assert.notEqual(sources[0].id, sources[1].id);
    assert.deepEqual(
      new Set(sources.map((s) => s.documentId)),
      new Set([a.id, b.id]),
    );
    return {
      answer: "FRIDGE-A uses 115 V and FRIDGE-B uses 230 V.",
      status: "answered",
      verdict: "correct",
      evidence: sources.map((s) => ({ sourceId: s.id, quote: s.text })),
    };
  });
  const saved = await db.qALibraryQuestion.findUniqueOrThrow({
    where: { id: q.id },
  });
  const r = JSON.parse(saved.resultJson!);
  assert.equal(saved.status, "complete");
  assert.equal(r.verdict, "correct");
  assert.equal(r.retrieval.documentsSearched, 2);
  assert.equal(
    (await db.qADocumentUsage.findFirstOrThrow({ where: { shop } })).questions,
    1,
  );
  await assert.rejects(
    lib.queueLibraryQuestion("outsider.myshopify.com", q.question, q.id),
    /unavailable/,
  );
  // Removing any participating source removes the associated library conversation.
  await store.deleteDocument(shop, a.id);
  assert.equal(await db.qALibraryQuestion.count({ where: { id: q.id } }), 0);
  assert.equal(
    await db.qALibrarySource.count({ where: { questionId: q.id } }),
    0,
  );
  assert.equal(await db.qADocument.count({ where: { id: b.id } }), 1);
});
test("source replacement is rejected before a paid library call and explicit retest binds current revisions", async () => {
  const shop = "library-revision.myshopify.com";
  const d = await source(
    shop,
    "old.pdf",
    "FRIDGE-A uses 115 V in the original source.",
  );
  const q = await lib.queueLibraryQuestion(
    shop,
    "What voltage does FRIDGE-A use?",
  );
  await db.qADocument.update({ where: { id: d.id }, data: { revision: 2 } });
  let calls = 0;
  await lib.processLibraryWork(shop, async () => {
    calls++;
    return {};
  });
  assert.equal(calls, 0);
  assert.equal(
    (await db.qALibraryQuestion.findUniqueOrThrow({ where: { id: q.id } }))
      .status,
    "failed",
  );
  const retest = await lib.queueLibraryQuestion(shop, q.question, q.id);
  assert.equal(
    (
      await db.qALibrarySource.findFirstOrThrow({
        where: { questionId: retest.id },
      })
    ).revision,
    2,
  );
});
test("library and per-document questions share the same daily allowance", async () => {
  const shop = "library-quota.myshopify.com";
  await source(
    shop,
    "source.pdf",
    "FRIDGE-A uses 115 V according to the printed source.",
  );
  await db.qADocumentUsage.create({
    data: {
      id: `${shop}:${new Date().toISOString().slice(0, 10)}`,
      shop,
      day: new Date().toISOString().slice(0, 10),
      uploads: 0,
      questions: 50,
    },
  });
  await assert.rejects(
    lib.queueLibraryQuestion(shop, "What voltage does FRIDGE-A use?"),
    /allowance/,
  );
  assert.equal(await db.qALibraryQuestion.count({ where: { shop } }), 0);
});
test("an interrupted paid request is not automatically replayed and expired/deleted sources erase library history", async () => {
  const shop = "library-cleanup.myshopify.com";
  await source(
    shop,
    "source.pdf",
    "FRIDGE-A uses 115 V according to this source.",
  );
  const q = await lib.queueLibraryQuestion(
    shop,
    "What voltage does FRIDGE-A use?",
  );
  await db.qALibraryQuestion.update({
    where: { id: q.id },
    data: { status: "running", leaseToken: "old", leaseUntil: new Date(0) },
  });
  let calls = 0;
  await lib.processLibraryWork(shop, async () => {
    calls++;
    return {};
  });
  assert.equal(calls, 0);
  assert.equal(
    (await db.qALibraryQuestion.findUniqueOrThrow({ where: { id: q.id } }))
      .status,
    "failed",
  );
  await disableShop(shop, true);
  assert.equal(await db.qALibraryQuestion.count({ where: { shop } }), 0);
  assert.equal(await db.qALibrarySource.count({ where: { shop } }), 0);
});
test("100-source search prioritizes an exact model and keeps selected context bounded and explicitly partial", async () => {
  const shop = "large-library.myshopify.com";
  const docs = [];
  for (let n = 0; n < 100; n++)
    docs.push(
      await source(
        shop,
        `supplier-${n}.pdf`,
        `Model QA-${String(n).padStart(5, "0")} uses ${n % 2 ? 230 : 115} V. These are synthetic specifications for this exact product only.`,
      ),
    );
  const refs = docs.map((d) => ({ documentId: d.id, revision: d.revision }));
  const found = await lib.retrieveLibraryEvidence(
    shop,
    refs,
    "What voltage does QA-00099 use?",
  );
  assert.equal(found.sources[0].documentId, docs[99].id);
  assert.equal(found.retrieval.documentsSearched, 100);
  assert.ok(found.sources.length <= 8);
  assert.ok(found.retrieval.contextCharacters <= 12000);
  assert.equal(found.retrieval.complete, false);
  await assert.rejects(
    lib.retrieveLibraryEvidence(
      "other.myshopify.com",
      refs,
      "What voltage does QA-00099 use?",
    ),
    /source changed/i,
  );
  const q = await lib.queueLibraryQuestion(
    shop,
    "What voltage does QA-00099 use?",
  );
  await lib.processLibraryWork(shop, async (_question, sources) => ({
    answer: "The cited source lists 230 V.",
    verdict: "correct",
    status: "answered",
    evidence: [{ sourceId: sources[0].id, quote: sources[0].text }],
  }));
  const result = JSON.parse(
    (await db.qALibraryQuestion.findUniqueOrThrow({ where: { id: q.id } }))
      .resultJson!,
  );
  assert.equal(result.verdict, "needs_review");
  assert.equal(result.retrieval.complete, false);
});
