import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const directory = mkdtempSync(join(tmpdir(), "document-search-"));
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
const { default: db, documentTransactionOptions } =
  await import("../app/db.server");
const {
  writeDocumentIndex,
  retrieveDocumentEvidence,
  DOCUMENT_CONTEXT_CHARACTERS,
  queryTerms,
} = await import("../app/services/documents/search.server");
const store = await import("../app/services/documents/store.server");
const base = {
  method: "pdf_text" as const,
  model: "test",
  extraction: {
    pages: [
      {
        page: 1,
        text: "FROST-A refrigerator: 33 F to 41 F. Returns within 30 days require an RMA.",
        readable: true,
      },
    ],
    models: [{ sku: "FROST-A", page: 1, quote: "FROST-A refrigerator" }],
    facts: [],
    warnings: [],
  },
};
async function document(shop: string, record = base) {
  return db.qADocument.create({
    data: {
      shop,
      fileName: "test.pdf",
      mimeType: "application/pdf",
      bytes: Buffer.from("%PDF-test"),
      sha256: "test",
      status: "ready",
      revision: 1,
      sourceReviewedAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
      extractionJson: JSON.stringify(record),
    },
  });
}
after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});
test("indexed evidence preserves exact quotes, expands common buyer terms and isolates stores and revisions", async () => {
  const d = await document("search.myshopify.com");
  const result = await retrieveDocumentEvidence(
    d.shop,
    d.id,
    1,
    "How cold does the fridge get?",
    "",
    base,
  );
  assert.ok(
    queryTerms("How cold does the fridge get?").includes("refrigerator"),
  );
  assert.equal(
    result.record.extraction.pages[0].text,
    base.extraction.pages[0].text,
  );
  assert.ok(await db.qADocumentTerm.count({ where: { documentId: d.id } }));
  await assert.rejects(
    retrieveDocumentEvidence(
      "other.myshopify.com",
      d.id,
      1,
      "How cold?",
      "",
      base,
    ),
    /Stale/,
  );
  await assert.rejects(
    retrieveDocumentEvidence(d.shop, d.id, 2, "How cold?", "", base),
    /Stale/,
  );
  await store.deleteDocument(d.shop, d.id);
  for (const model of [
    db.qADocumentPage,
    db.qADocumentProduct,
    db.qADocumentTerm,
  ])
    assert.equal(await model.count({ where: { documentId: d.id } }), 0);
});
test("large context is bounded without changing original page numbers or pretending every page was checked", async () => {
  const record = {
    ...base,
    extraction: {
      ...base.extraction,
      pages: [
        {
          page: 1,
          text:
            "FROST-A refrigerator temperature is 33 F to 41 F. " +
            "Cold chamber. ".repeat(420),
          readable: true,
        },
        {
          page: 2,
          text: "Packing material description. ".repeat(200),
          readable: true,
        },
        {
          page: 3,
          text: "Returns within 30 days. " + "RMA required. ".repeat(420),
          readable: true,
        },
      ],
    },
  };
  const d = await document("bounded.myshopify.com", record);
  const result = await retrieveDocumentEvidence(
    d.shop,
    d.id,
    1,
    "How cold is the fridge?",
    "FROST-A",
    record,
  );
  assert.equal(result.retrieval.complete, false);
  assert.ok(result.retrieval.contextCharacters <= DOCUMENT_CONTEXT_CHARACTERS);
  assert.ok(result.retrieval.selectedPages.includes(1));
  assert.ok(!result.retrieval.selectedPages.includes(2));
  assert.equal(
    result.record.extraction.pages[0].text,
    record.extraction.pages[0].text,
  );
  // Replacing an index removes all stale terms and product records.
  await db.qADocument.update({ where: { id: d.id }, data: { revision: 2 } });
  const replacement = {
    ...base,
    extraction: {
      ...base.extraction,
      pages: [
        {
          page: 1,
          text: "FROST-B refrigerator: 40 F to 44 F.",
          readable: true,
        },
      ],
      models: [{ sku: "FROST-B", page: 1, quote: "FROST-B refrigerator" }],
    },
  };
  await db.$transaction(
    (tx) => writeDocumentIndex(tx, d.shop, d.id, 2, replacement),
    documentTransactionOptions,
  );
  assert.equal(
    await db.qADocumentTerm.count({ where: { documentId: d.id, revision: 1 } }),
    0,
  );
  assert.equal(
    await db.qADocumentProduct.count({
      where: { documentId: d.id, sku: "FROST-A" },
    }),
    0,
  );
});
test("library handles 100 sources while loading extraction and conversation evidence for only the selected source", async () => {
  const shop = "library.myshopify.com";
  const docs = [];
  for (let i = 0; i < 100; i++) docs.push(await document(shop));
  const rows = await store.documentLibraryDashboard(shop, docs[52].id);
  assert.equal(rows.length, 100);
  assert.equal(rows.filter((d) => d.extractionJson !== null).length, 1);
  assert.equal(rows.find((d) => d.extractionJson)?.id, docs[52].id);
  await assert.rejects(
    store.uploadDocument(
      shop,
      "extra.pdf",
      "application/pdf",
      Buffer.from("%PDF-extra"),
    ),
    /100 documents/,
  );
});
test("partial evidence is saved as a reviewable draft even if a provider asserts a pass", async () => {
  const record = {
    ...base,
    extraction: {
      ...base.extraction,
      pages: [
        {
          page: 1,
          text:
            "FROST-A refrigerator temperature is 33 F to 41 F. " +
            "Cold chamber. ".repeat(420),
          readable: true,
        },
        {
          page: 2,
          text: "Packing material description. ".repeat(200),
          readable: true,
        },
        {
          page: 3,
          text: "Returns within 30 days. " + "RMA required. ".repeat(420),
          readable: true,
        },
      ],
    },
  };
  const d = await document("partial.myshopify.com", record);
  const q = await store.queueDocumentQuestion(
    d.shop,
    d.id,
    "How cold is the refrigerator?",
    "FROST-A",
  );
  let sentCharacters = 0;
  await store.processDocumentWork(d.shop, {
    extract: async () => record,
    answer: async (_question, _sku, source) => {
      sentCharacters = source.extraction.pages.reduce(
        (n, p) => n + p.text.length,
        0,
      );
      return {
        answer: "FROST-A has a 33 F minimum setting.",
        status: "answered",
        verdict: "correct",
        evidence: [
          {
            page: 1,
            quote: "FROST-A refrigerator temperature is 33 F to 41 F.",
          },
        ],
      };
    },
  });
  const saved = JSON.parse(
    (await db.qADocumentQuestion.findUniqueOrThrow({ where: { id: q.id } }))
      .resultJson!,
  );
  assert.equal(saved.verdict, "needs_review");
  assert.equal(saved.retrieval.complete, false);
  assert.ok(sentCharacters <= DOCUMENT_CONTEXT_CHARACTERS);
  assert.equal(saved.sourceRevision, 1);
  assert.equal(saved.sourceFileName, "test.pdf");
});
