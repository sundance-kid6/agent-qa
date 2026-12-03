import { processLibraryWork } from "./library.server";
import { openAiLibraryProvider } from "./library-provider.server";
import { reserveDocumentUsage as reserve } from "./usage.server";
import { retrieveDocumentEvidence, writeDocumentIndex } from "./search.server";
import { documentFailure } from "./errors";
import { createHash, randomUUID } from "node:crypto";
import db, { documentTransactionOptions } from "../../db.server";
import {
  DocumentInputError,
  DOCUMENT_RETENTION_DAYS,
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BATCH_FILES,
  MAX_DOCUMENT_BYTES,
  validateUpload,
  validateExtraction,
  documentModels,
} from "./contract";
import {
  type DocumentProviders,
  type ExtractionRecord,
  documentAiEnabled,
  openAiDocumentProviders,
} from "./provider.server";

export async function purgeDocuments(now = new Date()) {
  await db.qALibraryQuestion.deleteMany({ where: { expiresAt: { lte: now } } });
  await db.qADocument.deleteMany({ where: { expiresAt: { lte: now } } });
  await db.qADocumentUsage.deleteMany({
    where: {
      day: {
        lt: new Date(now.getTime() - 32 * 86400000).toISOString().slice(0, 10),
      },
    },
  });
}
export async function uploadDocument(
  shop: string,
  name: string,
  mime: string,
  bytes: Uint8Array,
  replaceId?: string,
) {
  const file = validateUpload(name, mime, bytes);
  await purgeDocuments();
  return db.$transaction(async (tx) => {
    if (
      (await tx.qASettings.findUnique({ where: { shop } }))?.installed === false
    )
      throw new DocumentInputError("Reopen the installed app first.");
    if (
      replaceId &&
      !(await tx.qADocument.findFirst({ where: { id: replaceId, shop } }))
    )
      throw new DocumentInputError("Document is unavailable.");
    if (
      !replaceId &&
      (await tx.qADocument.count({ where: { shop } })) >= MAX_DOCUMENTS
    )
      throw new DocumentInputError(
        `Delete a document before uploading another. Limit: ${MAX_DOCUMENTS} documents.`,
      );
    await reserve(tx, shop, "uploads");
    if (replaceId) {
      await tx.qADocumentQuestion.updateMany({
        where: {
          documentId: replaceId,
          shop,
          status: { in: ["queued", "running"] },
        },
        data: {
          status: "failed",
          leaseToken: null,
          resultJson: JSON.stringify({
            error:
              "Source replaced. Run the question again after reviewing the new document.",
          }),
        },
      });
      return tx.qADocument.update({
        where: { id: replaceId },
        data: {
          ...file,
          bytes: Buffer.from(bytes),
          sha256: createHash("sha256").update(bytes).digest("hex"),
          status: "queued",
          extractionJson: null,
          sourceReviewedAt: null,
          errorCode: null,
          leaseToken: null,
          leaseUntil: null,
          revision: { increment: 1 },
        },
      });
    }
    return tx.qADocument.create({
      data: {
        shop,
        ...file,
        bytes: Buffer.from(bytes),
        sha256: createHash("sha256").update(bytes).digest("hex"),
        expiresAt: new Date(Date.now() + DOCUMENT_RETENTION_DAYS * 86400000),
      },
    });
  }, documentTransactionOptions);
}
export async function uploadDocuments(
  shop: string,
  files: { name: string; mime: string; bytes: Uint8Array }[],
) {
  if (!files.length || files.length > MAX_DOCUMENT_BATCH_FILES)
    throw new DocumentInputError("Choose between 1 and 5 files per upload.");
  if (
    files.reduce((total, f) => total + f.bytes.length, 0) > MAX_DOCUMENT_BYTES
  )
    throw new DocumentInputError("Keep the combined upload within 5 MB.");
  const prepared = files.map((f) => ({
    ...validateUpload(f.name, f.mime, f.bytes),
    bytes: Buffer.from(f.bytes),
    sha256: createHash("sha256").update(f.bytes).digest("hex"),
  }));
  await purgeDocuments();
  return db.$transaction(async (tx) => {
    if (
      (await tx.qASettings.findUnique({ where: { shop } }))?.installed === false
    )
      throw new DocumentInputError("Reopen the installed app first.");
    if (
      (await tx.qADocument.count({ where: { shop } })) + files.length >
      MAX_DOCUMENTS
    )
      throw new DocumentInputError(
        `This batch exceeds the ${MAX_DOCUMENTS}-document library limit.`,
      );
    const saved = [];
    for (const file of prepared) {
      await reserve(tx, shop, "uploads");
      saved.push(
        await tx.qADocument.create({
          data: {
            shop,
            ...file,
            expiresAt: new Date(
              Date.now() + DOCUMENT_RETENTION_DAYS * 86400000,
            ),
          },
        }),
      );
    }
    return saved;
  }, documentTransactionOptions);
}
export async function reviewDocument(
  shop: string,
  id: string,
  revision: number,
) {
  const count = await db.qADocument.updateMany({
    where: {
      id,
      shop,
      revision,
      status: "ready",
      expiresAt: { gt: new Date() },
    },
    data: { sourceReviewedAt: new Date() },
  });
  if (!count.count)
    throw new DocumentInputError(
      "This document changed or is unavailable. Refresh and review it again.",
    );
}
export async function queueDocumentQuestion(
  shop: string,
  id: string,
  question: string,
  sku: string,
  parentId?: string,
) {
  question = question.trim();
  if (question.length < 5 || question.length > 1000)
    throw new DocumentInputError(
      "Use a question between 5 and 1,000 characters.",
    );
  return db.$transaction(async (tx) => {
    const doc = await tx.qADocument.findFirst({
      where: {
        id,
        shop,
        status: "ready",
        sourceReviewedAt: { not: null },
        expiresAt: { gt: new Date() },
      },
    });
    if (!doc?.extractionJson)
      throw new DocumentInputError(
        "Review and confirm the extracted source first.",
      );
    const record = JSON.parse(doc.extractionJson) as ExtractionRecord;
    if (!record.extraction.pages.some((p) => p.readable && p.text.trim()))
      throw new DocumentInputError(
        "No readable text is available. Upload a clearer source before testing.",
      );
    if (sku && !documentModels(record.extraction).includes(sku))
      throw new DocumentInputError(
        "Select the exact model to test or choose the whole document.",
      );
    if (
      await tx.qADocumentQuestion.count({
        where: { documentId: id, status: { in: ["queued", "running"] } },
      })
    )
      throw new DocumentInputError("Wait for the current question to finish.");
    if (parentId) {
      const parent = await tx.qADocumentQuestion.findFirst({
        where: { id: parentId, shop, documentId: id, status: "complete" },
      });
      if (!parent || parent.question !== question || parent.sku !== sku)
        throw new DocumentInputError(
          "Retest must use the same saved question and model.",
        );
    }
    if (
      (await tx.qADocumentQuestion.count({ where: { documentId: id } })) >= 100
    )
      throw new DocumentInputError(
        "This conversation has reached its 100-question limit. Start a new document test.",
      );
    await reserve(tx, shop, "questions");
    return tx.qADocumentQuestion.create({
      data: {
        shop,
        documentId: id,
        question,
        sku,
        parentId,
        sourceRevision: doc.revision,
      },
    });
  }, documentTransactionOptions);
}
export async function deleteDocument(shop: string, id: string) {
  await db.$transaction(async (tx) => {
    await tx.qASettings.upsert({
      where: { shop },
      create: { shop, activeRunId: null },
      update: { updatedAt: new Date() },
    });
    await tx.qALibraryQuestion.deleteMany({
      where: { shop, sources: { some: { documentId: id } } },
    });
    await tx.qADocument.deleteMany({ where: { id, shop } });
  }, documentTransactionOptions);
}
export async function documentDashboard(shop: string, id?: string) {
  await purgeDocuments();
  const rows = await db.qADocument.findMany({
    where: { shop, ...(id ? { id } : {}) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fileName: true,
      status: true,
      extractionJson: true,
      sourceReviewedAt: true,
      revision: true,
      errorCode: true,
      createdAt: true,
      expiresAt: true,
      questions: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          question: true,
          sku: true,
          parentId: true,
          status: true,
          resultJson: true,
          createdAt: true,
          sourceRevision: true,
        },
      },
    },
  });
  return rows;
}
export async function documentLibraryDashboard(
  shop: string,
  selectedId?: string,
) {
  await purgeDocuments();
  const library = await db.qADocument.findMany({
    where: { shop },
    orderBy: { createdAt: "desc" },
    take: MAX_DOCUMENTS,
    select: {
      id: true,
      fileName: true,
      status: true,
      sourceReviewedAt: true,
      revision: true,
      errorCode: true,
      createdAt: true,
      expiresAt: true,
      questions: {
        select: {
          id: true,
          question: true,
          sku: true,
          parentId: true,
          status: true,
          createdAt: true,
          sourceRevision: true,
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  const activeId =
    library.find((d) => d.id === selectedId)?.id ?? library[0]?.id;
  const [active] = activeId ? await documentDashboard(shop, activeId) : [];
  return library.map((d) =>
    d.id === active?.id
      ? active
      : {
          ...d,
          extractionJson: null,
          questions: d.questions.map((q) => ({ ...q, resultJson: null })),
        },
  );
}

export async function processDocumentWork(
  shop: string,
  providers: DocumentProviders,
) {
  await purgeDocuments();
  // Never replay a paid request automatically after an interrupted worker.
  const now = new Date();
  await db.qADocument.updateMany({
    where: { shop, status: "processing", leaseUntil: { lt: now } },
    data: {
      status: "failed",
      errorCode:
        "Processing was interrupted. Delete and upload again to retry.",
      leaseToken: null,
    },
  });
  await db.qADocumentQuestion.updateMany({
    where: { shop, status: "running", leaseUntil: { lt: now } },
    data: {
      status: "failed",
      resultJson: JSON.stringify({
        error: "Test interrupted. Retest explicitly to try again.",
      }),
      leaseToken: null,
    },
  });
  const doc = await db.qADocument.findFirst({
    where: { shop, status: "queued" },
    orderBy: { createdAt: "asc" },
  });
  if (doc) {
    const token = randomUUID();
    const claim = await db.qADocument.updateMany({
      where: { id: doc.id, shop, status: "queued" },
      data: {
        status: "processing",
        leaseToken: token,
        leaseUntil: new Date(Date.now() + 180000),
        attempts: { increment: 1 },
      },
    });
    if (!claim.count) return;
    try {
      const record = await providers.extract({
        bytes: doc.bytes,
        mimeType: doc.mimeType,
        fileName: doc.fileName,
      });
      validateExtraction(record.extraction, record.extraction.pages.length);
      await db.$transaction(async (tx) => {
        const saved = await tx.qADocument.updateMany({
          where: {
            id: doc.id,
            shop,
            status: "processing",
            leaseToken: token,
            revision: doc.revision,
            expiresAt: { gt: new Date() },
          },
          data: {
            status: "ready",
            extractionJson: JSON.stringify(record),
            revision: { increment: 1 },
            leaseToken: null,
            leaseUntil: null,
          },
        });
        if (saved.count)
          await writeDocumentIndex(tx, shop, doc.id, doc.revision + 1, record);
      }, documentTransactionOptions);
    } catch (error) {
      const failure = documentFailure(error);
      console.error("document_extraction_failed", {
        documentId: doc.id,
        code: failure.code,
        ...(failure.httpStatus === undefined
          ? {}
          : { httpStatus: failure.httpStatus }),
      });
      await db.qADocument.updateMany({
        where: { id: doc.id, shop, leaseToken: token },
        data: {
          status: "failed",
          errorCode: `[${failure.code}] ${failure.message}`,
          leaseToken: null,
          leaseUntil: null,
        },
      });
    }
    return;
  }
  const q = await db.qADocumentQuestion.findFirst({
    where: { shop, status: "queued" },
    orderBy: { createdAt: "asc" },
    include: {
      document: {
        select: {
          id: true,
          sourceReviewedAt: true,
          revision: true,
          extractionJson: true,
          sha256: true,
          fileName: true,
        },
      },
    },
  });
  if (!q) return;
  const token = randomUUID();
  const claim = await db.qADocumentQuestion.updateMany({
    where: { id: q.id, shop, status: "queued" },
    data: {
      status: "running",
      leaseToken: token,
      // Up to four bounded 45-second provider calls, plus validation and storage.
      leaseUntil: new Date(Date.now() + 240000),
    },
  });
  if (!claim.count) return;
  try {
    if (
      !q.document.sourceReviewedAt ||
      q.document.revision !== q.sourceRevision ||
      !q.document.extractionJson
    )
      throw new DocumentInputError("Stale source");
    const record = JSON.parse(q.document.extractionJson) as ExtractionRecord;
    const retrieved = await retrieveDocumentEvidence(
      shop,
      q.document.id,
      q.sourceRevision,
      q.question,
      q.sku,
      record,
    );
    const answer = retrieved.record.extraction.pages.length
      ? await providers.answer(q.question, q.sku, retrieved.record)
      : {
          answer:
            "No matching source pages were found. Review the original document or make the question more specific.",
          status: "insufficient_evidence",
          verdict: "needs_review",
          evidence: [],
        };
    // A partial retrieval must never become a blanket claim about the entire source.
    // Until retrieval recall is independently measured, expose a draft, not a pass.
    const checkedAnswer = retrieved.retrieval.complete
      ? answer
      : {
          ...answer,
          verdict: "needs_review",
          method: "partial_source_review",
          explanation:
            "Only selected source pages were checked. Review the cited pages and the original document; no full-document pass is claimed.",
        };
    await db.qADocumentQuestion.updateMany({
      where: {
        id: q.id,
        shop,
        leaseToken: token,
        document: { revision: q.sourceRevision, expiresAt: { gt: new Date() } },
      },
      data: {
        status: "complete",
        resultJson: JSON.stringify({
          ...checkedAnswer,
          retrieval: retrieved.retrieval,
          source: retrieved.record,
          sourceRevision: q.sourceRevision,
          sourceSha256: q.document.sha256,
          sourceFileName: q.document.fileName,
        }),
        finishedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
      },
    });
  } catch (error) {
    const failure = documentFailure(error);
    console.error("document_answer_failed", {
      questionId: q.id,
      code: failure.code,
      ...(failure.httpStatus === undefined
        ? {}
        : { httpStatus: failure.httpStatus }),
    });
    await db.qADocumentQuestion.updateMany({
      where: { id: q.id, shop, leaseToken: token },
      data: {
        status: "failed",
        resultJson: JSON.stringify({
          error: `[${failure.code}] ${failure.message} No pass is claimed.`,
          failureCode: failure.code,
        }),
        finishedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
      },
    });
  }
}
const active = new Set<string>();
export function kickDocumentWorker(shop: string) {
  if (active.has(shop) || !documentAiEnabled(shop)) return;
  active.add(shop);
  void (async () => {
    try {
      for (let i = 0; i < 10; i++) {
        await processDocumentWork(
          shop,
          openAiDocumentProviders(process.env.OPENAI_API_KEY!),
        );
        await processLibraryWork(
          shop,
          openAiLibraryProvider(process.env.OPENAI_API_KEY!),
        );
      }
    } finally {
      active.delete(shop);
    }
  })().catch(() => {});
}

export async function kickQueuedDocumentWorkers() {
  const [docs, questions, libraryQuestions] = await Promise.all([
    db.qADocument.findMany({
      where: { status: "queued" },
      select: { shop: true },
      take: 25,
    }),
    db.qADocumentQuestion.findMany({
      where: { status: "queued" },
      select: { shop: true },
      take: 25,
    }),
    db.qALibraryQuestion.findMany({
      where: { status: "queued" },
      select: { shop: true },
      take: 25,
    }),
  ]);
  const shops = new Set([
    ...docs.map((row) => row.shop),
    ...questions.map((row) => row.shop),
    ...libraryQuestions.map((row) => row.shop),
  ]);
  for (const shop of shops) kickDocumentWorker(shop);
}
