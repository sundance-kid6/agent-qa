import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const uri = process.env.DATABASE_URL ?? "";
if (
  !uri.startsWith("mongodb://127.0.0.1:") ||
  !new URL(uri).pathname.includes("test")
)
  throw new Error(
    "Mongo integration tests require an isolated localhost database with 'test' in its name.",
  );
const { default: db } = await import("../app/db.server.ts");
const documents = await import("../app/services/documents/store.server.ts");
const qa = await import("../app/services/qa/store.server.ts");
const shop = `mongo-${randomUUID()}.myshopify.com`;
test("MongoDB stops only the selected QA run and preserves other jobs and stores", async () => {
  const own = `stop-${randomUUID()}.myshopify.com`;
  const other = `stop-other-${randomUUID()}.myshopify.com`;
  try {
    const first = await qa.queueRun(own);
    const token = await qa.claimRun(first.id);
    const foreign = await qa.queueRun(other);
    assert.equal(await qa.stopQaRun(own, foreign.id), false);
    await db.qAResult.create({ data: {
      runId: first.id, questionId: "saved", question: "Saved question?",
      transport: "answered_unverified", verdict: "needs_review",
      explanation: "Saved", evidenceJson: "[]", rawJson: "{}", elapsedMs: 1,
    } });
    assert.equal(await qa.stopQaRun(own, first.id), true);
    assert.equal(await qa.ownsRun(first.id, own, token!), false);
    assert.equal(await db.qAResult.count({ where: { runId: first.id } }), 1);
    const next = await qa.queueRun(own);
    assert.equal(await qa.stopQaRun(own, first.id), false);
    assert.equal((await db.qASettings.findUniqueOrThrow({ where: { shop: own } })).activeRunId, next.id);
    await qa.stopQaRun(own, next.id);
    const catalog = await qa.queueRun(own, "catalog_coverage");
    assert.equal(await qa.stopQaRun(own, catalog.id), false);
    assert.equal((await db.qARun.findUniqueOrThrow({ where: { id: foreign.id } })).status, "queued");
  } finally {
    await qa.disableShop(own, true);
    await qa.disableShop(other, true);
  }
});
after(async () => {
  await qa.disableShop(shop, true);
  await db.$disconnect();
});

test("MongoDB preserves sessions, tenant isolation, transactions and relation cleanup", async () => {
  await db.session.create({
    data: {
      id: `offline_${shop}`,
      shop,
      state: "test",
      accessToken: "test-only",
      userId: 9007199254740993n,
    },
  });
  assert.equal(
    (await db.session.findUniqueOrThrow({ where: { id: `offline_${shop}` } }))
      .userId,
    9007199254740993n,
  );
  const run = await qa.queueRun(shop);
  assert.ok(
    await qa.claimRun(run.id),
    "a newly queued run must be claimable when no delay is set",
  );
  await db.qAResult.create({
    data: {
      runId: run.id,
      questionId: "test",
      question: "Test?",
      transport: "test",
      verdict: "needs_review",
      explanation: "test",
      evidenceJson: "[]",
      rawJson: "{}",
      elapsedMs: 0,
    },
  });
  assert.equal(
    await db.qARun.count({ where: { shop: "other.myshopify.com" } }),
    0,
  );
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.batchAudit.create({
        data: { shop, totalProducts: 1, averageScore: 0, criticalGaps: 0 },
      });
      throw new Error("rollback");
    }),
  );
  assert.equal(await db.batchAudit.count({ where: { shop } }), 0);
  const catalog = await db.catalogReviewRun.create({
    data: {
      shop,
      sourcesJson: "[]",
      unresolvedJson: "[]",
      budgetJson: "{}",
      moreProducts: false,
      proposals: {
        create: [
          {
            targetKey: "test",
            proposalJson: "{}",
            events: {
              create: [{ action: "test", beforeJson: "{}", afterJson: "{}" }],
            },
          },
        ],
      },
    },
    include: { proposals: true },
  });
  await assert.rejects(
    db.catalogProposal.create({
      data: { runId: catalog.id, targetKey: "test", proposalJson: "{}" },
    }),
    "compound uniqueness must be enforced",
  );
  await db.catalogReviewRun.deleteMany({ where: { id: catalog.id, shop } });
  assert.equal(
    await db.catalogProposal.count({ where: { runId: catalog.id } }),
    0,
  );
  assert.equal(
    await db.catalogReviewEvent.count({
      where: { proposalId: catalog.proposals[0].id },
    }),
    0,
  );
  await db.refundPolicyDraft.create({
    data: { shop, sourceHash: "test", proposedText: "test draft" },
  });
  await db.qARun.delete({ where: { id: run.id } });
  assert.equal(await db.qAResult.count({ where: { runId: run.id } }), 0);
});

test("MongoDB document upload, extraction, review, question and deletion retain source bytes and evidence", async () => {
  const bytes = Buffer.from("%PDF-1.4 test fixture");
  const record = {
    method: "pdf_text" as const,
    model: "test",
    extraction: {
      pages: [{ page: 1, text: "FREEZER-A uses 115 V.", readable: true }],
      facts: [
        {
          sku: "FREEZER-A",
          field: "voltage" as const,
          value: "115",
          unit: "V",
          page: 1,
          quote: "FREEZER-A uses 115 V.",
        },
      ],
      warnings: [],
    },
  };
  const providers = {
    extract: async () => record,
    answer: async () => ({
      answer: "This model uses 115 V.",
      status: "answered",
      verdict: "correct",
      evidence: [{ page: 1, quote: "FREEZER-A uses 115 V." }],
    }),
  };
  const d = await documents.uploadDocument(
    shop,
    "test.pdf",
    "application/pdf",
    bytes,
  );
  assert.deepEqual(
    Buffer.from(
      (await db.qADocument.findUniqueOrThrow({ where: { id: d.id } })).bytes,
    ),
    bytes,
  );
  await documents.processDocumentWork(shop, providers);
  const ready = await db.qADocument.findUniqueOrThrow({ where: { id: d.id } });
  assert.equal(ready.status, "ready");
  await documents.reviewDocument(shop, d.id, ready.revision);
  await documents.queueDocumentQuestion(
    shop,
    d.id,
    "What voltage is FREEZER-A?",
    "",
  );
  await documents.processDocumentWork(shop, providers);
  const view = await documents.documentDashboard(shop);
  assert.equal(
    view.find((row) => row.id === d.id)?.questions[0]?.status,
    "complete",
  );
  await assert.rejects(
    documents.queueDocumentQuestion(
      "other.myshopify.com",
      d.id,
      "What voltage is this?",
      "",
    ),
  );
  await documents.deleteDocument(shop, d.id);
  assert.equal(
    await db.qADocumentQuestion.count({ where: { documentId: d.id } }),
    0,
  );
});

test("SQL to MongoDB copy preserves bytes, dates and big integers, resumes and rejects changed targets", async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { execFileSync } = await import("node:child_process");
  const { copyDatabase } = await import("../scripts/copy-to-mongodb.mjs");
  const directory = mkdtempSync(join(tmpdir(), "mongo-copy-test-"));
  writeFileSync(join(directory, "source.db"), "");
  const sourceUrl = `file:${join(directory, "source.db")}`;
  const targetUrl = new URL(uri);
  targetUrl.pathname += "_copy_test";
  for (const [schema, url] of [
    ["app/db/schema.prisma", sourceUrl],
    ["app/db/mongodb/schema.prisma", targetUrl.href],
  ]) {
    execFileSync(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "db",
        "push",
        "--schema",
        schema,
        "--skip-generate",
      ],
      { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
    );
  }
  const sourceModule = await import(
    pathToFileURL(resolve("node_modules/.prisma/agentqa-copy-source/index.js"))
      .href
  );
  const targetModule = await import(
    pathToFileURL(resolve("node_modules/.prisma/agentqa-copy-target/index.js"))
      .href
  );
  const source = new sourceModule.PrismaClient({
    datasources: { db: { url: sourceUrl } },
  });
  const target = new targetModule.PrismaClient({
    datasources: { db: { url: targetUrl.href } },
  });
  const models = sourceModule.Prisma.dmmf.datamodel.models;
  try {
    // This test database is disposable and has no application sessions.
    for (const model of [...models].reverse())
      await target[
        model.name[0].toLowerCase() + model.name.slice(1)
      ].deleteMany();
    await source.session.create({
      data: {
        id: "copy-session",
        shop,
        state: "test",
        accessToken: "test-only",
        userId: 9007199254740993n,
      },
    });
    const sourceDocument = await source.qADocument.create({
      data: {
        shop,
        fileName: "copy.pdf",
        mimeType: "application/pdf",
        bytes: Buffer.from("%PDF-copy"),
        sha256: "test-hash",
        expiresAt: new Date("2030-01-01T00:00:00Z"),
      },
    });
    const initial = await copyDatabase({ source, target, models });
    assert.ok(initial.some((row) => row.source === 1 && row.target === 0));
    assert.equal(await target.session.count(), 0, "preflight must not write");
    await copyDatabase({ source, target, models, write: true });
    assert.deepEqual(
      Buffer.from(
        (
          await target.qADocument.findUniqueOrThrow({
            where: { id: sourceDocument.id },
          })
        ).bytes,
      ),
      Buffer.from("%PDF-copy"),
    );
    assert.equal(
      (
        await target.session.findUniqueOrThrow({
          where: { id: "copy-session" },
        })
      ).userId,
      9007199254740993n,
    );
    await copyDatabase({ source, target, models, write: true });
    assert.equal(
      await target.session.count(),
      1,
      "a repeated copy must not duplicate records",
    );
    await target.session.update({
      where: { id: "copy-session" },
      data: { state: "changed" },
    });
    await assert.rejects(
      copyDatabase({ source, target, models, write: true }),
      /Target conflict/,
    );
    assert.equal(
      (
        await source.session.findUniqueOrThrow({
          where: { id: "copy-session" },
        })
      ).state,
      "test",
    );
  } finally {
    for (const model of [...models].reverse())
      await target[
        model.name[0].toLowerCase() + model.name.slice(1)
      ].deleteMany();
    await source.$disconnect();
    await target.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("MongoDB review pagination is bounded, stable after approval and isolated by tenant", async () => {
  const { loadReview } = await import("../app/services/catalog-review/store.server.ts");
  const run = await db.catalogReviewRun.create({ data: {
    shop, sourcesJson: "[]", unresolvedJson: "[]", budgetJson: "{}", moreProducts: false,
    proposals: { create: Array.from({ length: 121 }, (_, i) => ({
      targetKey: `page-${String(i).padStart(4, "0")}`, proposalJson: "{}",
    })) },
  } });
  const first = (await loadReview(shop, run.id))!;
  assert.equal(first.proposals.length, 50);
  assert.equal(first.proposalCounts.total, 121);
  await db.catalogProposal.update({ where: { id: first.proposals[0].id }, data: { status: "approved" } });
  const second = (await loadReview(shop, run.id, { after: first.proposalPage.nextCursor! }))!;
  const third = (await loadReview(shop, run.id, { after: second.proposalPage.nextCursor! }))!;
  assert.equal(second.proposalCounts.approved, 1);
  assert.equal(second.proposals.length, 50);
  assert.equal(third.proposals.length, 21);
  assert.equal(third.proposalPage.hasNextPage, false);
  assert.equal(new Set([...first.proposals, ...second.proposals, ...third.proposals].map(p => p.id)).size, 121);
  assert.equal(await loadReview("other.myshopify.com", run.id), null);
  await assert.rejects(() => loadReview(shop, run.id, { after: randomUUID() }), /cursor/);
});

test("MongoDB pause during AI saves usage and resumes the next batch without duplicate calls", async () => {
  const { executeCatalogReview, pauseCatalogReview } = await import("../app/services/catalog-review/worker.server.ts");
  const { CATALOG_REVIEW_TRIGGER } = await import("../app/services/catalog-review/contract.ts");
  const { MockExtractionProvider } = await import("../engine/ai/adapter.ts");
  const run = await qa.queueRun(shop, CATALOG_REVIEW_TRIGGER, undefined, { mode: "all" });
  const reader = { graphql: async (_query: string, options?: { variables: Record<string, unknown> }) => {
    const after = Number(options?.variables.after ?? 0);
    const end = Math.min(60, after + Number(options?.variables.first ?? 10));
    return { ok: true, json: async () => ({ data: { shop: { myshopifyDomain: shop }, products: {
      nodes: Array.from({ length: end - after }, (_, i) => ({
        id: `gid://shopify/Product/${after + i + 1}`, title: `Range ${after + i + 1}`,
        description: "Electrical: 208V.", updatedAt: "2026-12-03", voltage: null, phase: null, btu: null,
        amperage: null, wattage: null,
        variants: { nodes: [{ id: `gid://shopify/ProductVariant/${after + i + 1}`, title: "Default", selectedOptions: [],
          voltage: null, phase: null, btu: null, amperage: null, wattage: null }], pageInfo: { hasNextPage: false } },
      })), pageInfo: { hasNextPage: end < 60, endCursor: String(end) },
    } } }) };
  } };
  const base = new MockExtractionProvider({ verticalMetafields: { voltage: { value: "208", quote: "Electrical: 208V", confidence: 1 } } });
  const ids: string[] = [];
  const provider = { name: base.name, generateFixes: async (...args: Parameters<typeof base.generateFixes>) => {
    ids.push(args[0].id);
    if (ids.length === 1) await pauseCatalogReview(shop, run.id);
    return base.generateFixes(...args);
  } };
  await executeCatalogReview(run.id, shop, async () => reader, provider);
  const paused = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(paused.status, "paused");
  assert.equal(JSON.parse(paused.summaryJson!).ai.completed, 10);
  await qa.queueRun(shop, CATALOG_REVIEW_TRIGGER, run.id);
  await executeCatalogReview(run.id, shop, async () => reader, provider);
  const done = await db.qARun.findUniqueOrThrow({ where: { id: run.id } });
  assert.equal(done.status, "complete");
  assert.equal(JSON.parse(done.summaryJson!).productsScanned, 60);
  assert.equal(JSON.parse(done.summaryJson!).ai.completed, 20);
  assert.equal(new Set(ids).size, ids.length);
});

test("MongoDB full-catalog worker follows variant pages and saves separate product results", async () => {
  const { executeCatalogCoverage } =
    await import("../app/services/catalog-coverage/worker.server.ts");
  const { CATALOG_COVERAGE_TRIGGER } =
    await import("../app/services/catalog-coverage/contract.ts");
  const run = await qa.queueRun(shop, CATALOG_COVERAGE_TRIGGER);
  const admin = {
    graphql: async (query: string) => ({
      ok: true,
      json: async () => ({
        data: {
          shop: { myshopifyDomain: shop },
          ...(query.includes("CoverageVariants")
            ? {
                product: {
                  id: "gid://shopify/Product/coverage",
                  variants: {
                    nodes: [{ id: "v-11", sku: null, barcode: "test" }],
                    pageInfo: { hasNextPage: false, endCursor: "v-11" },
                  },
                },
              }
            : {
                products: {
                  nodes: [
                    {
                      id: "gid://shopify/Product/coverage",
                      title: "Test coverage product",
                      description: "Test",
                      vendor: "Test",
                      category: { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Refrigerators", fullName: "Equipment > Refrigerators" },
                      variants: {
                        nodes: [{ id: "v-1", sku: "TEST", barcode: "test" }],
                        pageInfo: { hasNextPage: true, endCursor: "v-1" },
                      },
                    },
                  ],
                  pageInfo: { hasNextPage: false, endCursor: "p-end" },
                },
              }),
        },
      }),
    }),
  };
  await executeCatalogCoverage(run.id, shop, async () => admin);
  assert.equal(
    (await db.qARun.findUniqueOrThrow({ where: { id: run.id } })).status,
    "complete",
  );
  const result = await db.qACatalogCoverageResult.findFirstOrThrow({
    where: { runId: run.id, shop },
  });
  assert.equal(result.variants, 2);
  const {readCatalogCategories}=await import('../app/services/catalog-categories.server.ts');
  const directory=await readCatalogCategories(shop);
  assert.equal(directory.tree[0].children[0].label,'Refrigerators');
  assert.equal(directory.tree[0].count,1);
  assert.match(result.issuesJson, /sku/);
  await db.qARun.delete({ where: { id: run.id } });
  assert.equal(
    await db.qACatalogCoverageResult.count({ where: { runId: run.id } }),
    0,
  );
});

test("MongoDB library batches share quotas, pin sources and remove conversations on document deletion", async()=>{
 const {queueLibraryQuestion,processLibraryWork}=await import('../app/services/documents/library.server.ts');
 const batchShop=`library-${randomUUID()}.myshopify.com`;
 try {
 const files=[1,2,3,4].map(i=>({name:`library-${i}.pdf`,mime:'application/pdf',bytes:Buffer.from('%PDF-test')}));
 const docs=await documents.uploadDocuments(batchShop,files);
 await assert.rejects(documents.uploadDocuments(batchShop,files.slice(0,2)),/allowance/);
 assert.equal(await db.qADocument.count({where:{shop:batchShop}}),4);
 assert.equal((await db.qADocumentUsage.findFirstOrThrow({where:{shop:batchShop}})).uploads,4);
 for(const [i,d] of docs.entries()) await db.qADocument.update({where:{id:d.id},data:{status:'ready',sourceReviewedAt:new Date(),extractionJson:JSON.stringify({method:'pdf_text',model:'test',extraction:{pages:[{page:1,readable:true,text:`Model TEST-${i} uses ${115+i} volts.`}],models:[],facts:[],warnings:[]}})}});
 const q=await queueLibraryQuestion(batchShop,'What voltage does TEST-0 use?');
 assert.equal(await db.qALibrarySource.count({where:{questionId:q.id}}),4);
 let calls=0;
 await processLibraryWork(batchShop,async(_,sources)=>{calls++;assert.equal(sources.length,4);return{answer:'TEST-0 uses 115 volts.',status:'answered',verdict:'correct',evidence:[]};});
 assert.equal(calls,1);
 assert.equal((await db.qALibraryQuestion.findUniqueOrThrow({where:{id:q.id}})).status,'complete');
 assert.equal((await db.qADocumentUsage.findFirstOrThrow({where:{shop:batchShop}})).questions,1);
 await documents.deleteDocument(batchShop,docs[0].id);
 assert.equal(await db.qALibraryQuestion.count({where:{shop:batchShop}}),0);
 assert.equal(await db.qALibrarySource.count({where:{shop:batchShop}}),0);
 }finally{await qa.disableShop(batchShop,true);}
});
