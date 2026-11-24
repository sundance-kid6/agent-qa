import { documentFailure } from "./errors";
import { createHash, randomUUID } from "node:crypto";
import db from "../../db.server";
import {
  DocumentInputError,
  DOCUMENT_RETENTION_DAYS,
  MAX_DOCUMENTS,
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
  await db.qADocument.deleteMany({ where: { expiresAt: { lte: now } } });
  await db.qADocumentUsage.deleteMany({
    where: {
      day: {
        lt: new Date(now.getTime() - 32 * 86400000).toISOString().slice(0, 10),
      },
    },
  });
}
async function reserve(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  shop: string,
  kind: "uploads" | "questions",
) {
  const day = new Date().toISOString().slice(0, 10),
    id = `${shop}:${day}`;
  await tx.qADocumentUsage.upsert({
    where: { id },
    create: { id, shop, day },
    update: {},
  });
  const result = await tx.qADocumentUsage.updateMany({
    where: { id, [kind]: { lt: kind === "uploads" ? 5 : 50 } },
    data: { [kind]: { increment: 1 } },
  });
  if (!result.count)
    throw new DocumentInputError(
      "Today's document testing allowance has been reached.",
    );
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
  return db.$transaction(
    async (tx) => {
      if (
        (await tx.qASettings.findUnique({ where: { shop } }))?.installed ===
        false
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
          "Delete a document before uploading another. Limit: 5 documents.",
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
    },
    { isolationLevel: "Serializable" },
  );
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
  return db.$transaction(
    async (tx) => {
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
      if (!record.extraction.pages.some(p => p.readable && p.text.trim()))
        throw new DocumentInputError("No readable text is available. Upload a clearer source before testing.");
      if (sku && !documentModels(record.extraction).includes(sku))
        throw new DocumentInputError("Select the exact model to test or choose the whole document.");
      if (
        await tx.qADocumentQuestion.count({
          where: { documentId: id, status: { in: ["queued", "running"] } },
        })
      )
        throw new DocumentInputError(
          "Wait for the current question to finish.",
        );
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
        (await tx.qADocumentQuestion.count({ where: { documentId: id } })) >=
        100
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
    },
    { isolationLevel: "Serializable" },
  );
}
export async function deleteDocument(shop: string, id: string) {
  await db.qADocument.deleteMany({ where: { id, shop } });
}
export async function documentDashboard(shop: string) {
  await purgeDocuments();
  const rows = await db.qADocument.findMany({
    where: { shop },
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
        await tx.qADocumentPage.deleteMany({ where: { documentId: doc.id } });
        await tx.qADocumentFact.deleteMany({ where: { documentId: doc.id } });

        if (record.extraction.pages.length > 0) {
          await tx.qADocumentPage.createMany({
            data: record.extraction.pages.map((p) => ({
              documentId: doc.id,
              shop,
              page: p.page,
              text: p.text,
              readable: p.readable,
            })),
          });
        }

        if (record.extraction.facts.length > 0) {
          await tx.qADocumentFact.createMany({
            data: record.extraction.facts.map((f) => ({
              documentId: doc.id,
              shop,
              sku: f.sku,
              field: f.field,
              value: f.value,
              unit: f.unit,
              page: f.page,
              quote: f.quote,
            })),
          });
        }

        await tx.qADocument.updateMany({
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
      });
    } catch (error) {
      const failure = documentFailure(error);
      console.error("document_extraction_failed", {
        documentId: doc.id,
        code: failure.code,
        ...(failure.httpStatus === undefined ? {} : { httpStatus: failure.httpStatus }),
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
    include: { document: true },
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
    const answer = await providers.answer(q.question, q.sku, record, {
      shop: q.shop,
      documentId: q.documentId,
    });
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
          ...answer,
          source: record,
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
      ...(failure.httpStatus === undefined ? {} : { httpStatus: failure.httpStatus }),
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
      for (let i = 0; i < 10; i++)
        await processDocumentWork(
          shop,
          openAiDocumentProviders(process.env.OPENAI_API_KEY!),
        );
    } finally {
      active.delete(shop);
    }
  })().catch(() => {});
}

export async function backfillDocumentPages(shop?: string) {
  const docs = await db.qADocument.findMany({
    where: {
      status: "ready",
      extractionJson: { not: null },
      ...(shop ? { shop } : {}),
      pages: { none: {} },
    },
    select: { id: true, shop: true, extractionJson: true },
  });
  for (const doc of docs) {
    if (!doc.extractionJson) continue;
    try {
      const record = JSON.parse(doc.extractionJson) as ExtractionRecord;
      if (record?.extraction?.pages?.length) {
        await db.qADocumentPage.createMany({
          data: record.extraction.pages.map((p) => ({
            documentId: doc.id,
            shop: doc.shop,
            page: p.page,
            text: p.text,
            readable: p.readable,
          })),
          skipDuplicates: true,
        });
      }
      if (record?.extraction?.facts?.length) {
        await db.qADocumentFact.createMany({
          data: record.extraction.facts.map((f) => ({
            documentId: doc.id,
            shop: doc.shop,
            sku: f.sku,
            field: f.field,
            value: f.value,
            unit: f.unit,
            page: f.page,
            quote: f.quote,
          })),
          skipDuplicates: true,
        });
      }
    } catch {
      // ignore parse errors during backfill
    }
  }
}
