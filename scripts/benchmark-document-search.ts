import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
// This benchmark creates and deletes only disposable local test data.
const uri = process.env.DATABASE_URL ?? "";
if (
  !uri.startsWith("mongodb://127.0.0.1:") ||
  !new URL(uri).pathname.includes("test")
)
  throw Error("Use an isolated localhost MongoDB test database.");
const { default: db, documentTransactionOptions } =
  await import("../app/db.server");
const { readPdfPages } =
  await import("../app/services/documents/provider.server");
const { prepareExtraction } =
  await import("../app/services/documents/contract");
const { writeDocumentIndex, retrieveDocumentEvidence } =
  await import("../app/services/documents/search.server");
const { documentLibraryDashboard } =
  await import("../app/services/documents/store.server");
const root = resolve(process.argv[2] ?? "/tmp/agentready-scale-fixtures");
const fixtures = JSON.parse(
  await readFile(resolve(root, "document-records.json"), "utf8"),
);
const shop = `scale-${randomUUID()}.myshopify.com`;
const documents = [];
const measurements: number[] = [];
const started = performance.now();
try {
  for (const fixture of fixtures) {
    const bytes = await readFile(resolve(root, "pdfs", fixture.fileName));
    const pages = await readPdfPages(bytes); // Parse each PDF once, not once per question.
    const record = {
      ...fixture,
      extraction: prepareExtraction(
        { ...fixture.extraction, pages },
        pages.length,
      ),
    };
    const document = await db.qADocument.create({
      data: {
        shop,
        fileName: fixture.fileName,
        mimeType: "application/pdf",
        bytes,
        sha256: "synthetic-test",
        status: "ready",
        revision: 1,
        sourceReviewedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
        extractionJson: JSON.stringify(record),
      },
    });
    await db.$transaction(
      (tx) => writeDocumentIndex(tx, shop, document.id, 1, record),
      documentTransactionOptions,
    );
    documents.push({ document, record });
  }
  const ingestionMs = performance.now() - started;
  const first = documents[0].document;
  const plan: any = await db.$runCommandRaw({
    explain: {
      find: "QADocumentTerm",
      filter: {
        shop,
        documentId: first.id,
        revision: 1,
        term: { $in: ["qa-00001", "temperature"] },
      },
    },
    verbosity: "executionStats",
  });
  assert.ok(
    JSON.stringify(plan.queryPlanner.winningPlan).includes("IXSCAN"),
    "MongoDB must use an index rather than scan the corpus",
  );
  let maxCharacters = 0;
  for (const { document, record } of documents) {
    const model = record.extraction.models[0].sku;
    const begin = performance.now();
    const result = await retrieveDocumentEvidence(
      shop,
      document.id,
      1,
      `What is documented about ${model}?`,
      model,
      record,
    );
    measurements.push(performance.now() - begin);
    assert.ok(
      result.record.extraction.pages.some((p) => p.text.includes(model)),
    );
    assert.ok(result.retrieval.contextCharacters <= 12000);
    maxCharacters = Math.max(
      maxCharacters,
      result.retrieval.contextCharacters + result.retrieval.factCharacters,
    );
  }
  const begin = performance.now();
  const library = await documentLibraryDashboard(
    shop,
    documents.at(-1)!.document.id,
  );
  const libraryMs = performance.now() - begin;
  assert.equal(library.length, 100);
  assert.equal(library.filter((d) => d.extractionJson).length, 1);
  measurements.sort((a, b) => a - b);
  const report = {
    environment:
      "Local MongoDB replica set; synthetic sources; no AI or network latency included",
    indexScan: true,
    indexDocumentsExamined: plan.executionStats.totalDocsExamined,
    documents: documents.length,
    pages: await db.qADocumentPage.count({ where: { shop } }),
    products: await db.qADocumentProduct.count({ where: { shop } }),
    terms: await db.qADocumentTerm.count({ where: { shop } }),
    ingestionMs: Math.round(ingestionMs),
    queries: measurements.length,
    retrievalP50Ms: +measurements[49].toFixed(2),
    retrievalP95Ms: +measurements[94].toFixed(2),
    maxSourceCharacters: maxCharacters,
    libraryMs: +libraryMs.toFixed(2),
    loadedConversationSources: library.filter((d) => d.extractionJson).length,
  };
  await writeFile(
    resolve(root, "benchmark.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await db.qADocument.deleteMany({ where: { shop } });
  await db.$disconnect();
}
