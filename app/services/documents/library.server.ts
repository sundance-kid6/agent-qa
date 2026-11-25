import { randomUUID } from "node:crypto";
import db, { documentTransactionOptions } from "../../db.server";
import { DocumentInputError } from "./contract";
import { documentFailure } from "./errors";
import type { ExtractionRecord } from "./provider.server";
import { queryTerms, writeDocumentIndex } from "./search.server";
import { reserveDocumentUsage } from "./usage.server";
import type { LibraryProvider, LibrarySource } from "./library-provider.server";
export async function queueLibraryQuestion(
  shop: string,
  question: string,
  parentId?: string,
) {
  const query = question.trim();
  if (query.length < 5 || query.length > 1000)
    throw new DocumentInputError(
      "Ask a question between 5 and 1000 characters.",
    );
  return db.$transaction(async (tx) => {
    if (
      (
        await tx.qASettings.upsert({
          where: { shop },
          create: { shop, activeRunId: null },
          update: { updatedAt: new Date() },
        })
      ).installed === false
    )
      throw new DocumentInputError("Reopen the installed app first.");
    if (
      await tx.qALibraryQuestion.count({
        where: { shop, status: { in: ["queued", "running"] } },
      })
    )
      throw new DocumentInputError(
        "Wait for the current library question to finish.",
      );
    if (
      parentId &&
      !(await tx.qALibraryQuestion.findFirst({
        where: { id: parentId, shop, question: query },
      }))
    )
      throw new DocumentInputError("Original library question is unavailable.");
    const docs = await tx.qADocument.findMany({
      where: {
        shop,
        status: "ready",
        sourceReviewedAt: { not: null },
        expiresAt: { gt: new Date() },
      },
      select: { id: true, revision: true, expiresAt: true },
      take: 100,
    });
    if (!docs.length)
      throw new DocumentInputError("Review at least one ready document first.");
    await reserveDocumentUsage(tx, shop, "questions");
    const saved = await tx.qALibraryQuestion.create({
      data: {
        shop,
        question: query,
        parentId: parentId ?? null,
        expiresAt: new Date(Math.min(...docs.map((d) => +d.expiresAt))),
      },
    });
    await tx.qALibrarySource.createMany({
      data: docs.map((d) => ({
        shop,
        questionId: saved.id,
        documentId: d.id,
        revision: d.revision,
      })),
    });
    return saved;
  }, documentTransactionOptions);
}
export async function retrieveLibraryEvidence(
  shop: string,
  refs: { documentId: string; revision: number }[],
  question: string,
) {
  const docs = await db.qADocument.findMany({
    where: {
      shop,
      status: "ready",
      sourceReviewedAt: { not: null },
      expiresAt: { gt: new Date() },
      OR: refs.map((r) => ({ id: r.documentId, revision: r.revision })),
    },
    select: { id: true, fileName: true, sha256: true, revision: true },
  });
  if (docs.length !== refs.length)
    throw new DocumentInputError(
      "A source changed or expired. Review it and retest this question.",
    );
  const scope = {
    shop,
    OR: refs.map((r) => ({ documentId: r.documentId, revision: r.revision })),
  };
  const indexed = await db.qADocumentPage.findMany({
    where: scope,
    select: { documentId: true, revision: true },
  });
  const hasIndex = new Set(indexed.map((p) => `${p.documentId}:${p.revision}`));
  for (const d of docs) {
    if (hasIndex.has(`${d.id}:${d.revision}`)) continue;
    const original = await db.qADocument.findFirst({
      where: { id: d.id, shop, revision: d.revision, status: "ready" },
      select: { extractionJson: true },
    });
    if (!original?.extractionJson)
      throw new DocumentInputError("Source text is unavailable.");
    await db.$transaction(async (tx) => {
      const live = await tx.qADocument.findFirst({
        where: {
          id: d.id,
          shop,
          revision: d.revision,
          status: "ready",
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!live) throw new DocumentInputError("Source changed.");
      await writeDocumentIndex(
        tx,
        shop,
        d.id,
        d.revision,
        JSON.parse(original.extractionJson!) as ExtractionRecord,
      );
    }, documentTransactionOptions);
  }
  const terms = queryTerms(question);
  const hits = terms.length
    ? await db.qADocumentTerm.findMany({
        where: { ...scope, term: { in: terms } },
        select: { documentId: true, revision: true, page: true, term: true },
      })
    : [];
  const scores = new Map<
    string,
    { documentId: string; revision: number; page: number; score: number }
  >();
  for (const hit of hits) {
    const key = `${hit.documentId}:${hit.revision}:${hit.page}`;
    const p = scores.get(key) ?? {
      documentId: hit.documentId,
      revision: hit.revision,
      page: hit.page,
      score: 0,
    };
    p.score += /\d/.test(hit.term) && hit.term.length >= 4 ? 50 : 1;
    scores.set(key, p);
  }
  const totalPages = await db.qADocumentPage.count({
    where: { ...scope, readable: true },
  });
  const smallPages =
    totalPages <= 8
      ? await db.qADocumentPage.findMany({
          where: { ...scope, readable: true },
          select: { documentId: true, revision: true, page: true, text: true },
        })
      : [];
  const useAll =
    smallPages.length > 0 &&
    smallPages.reduce((n, p) => n + p.text.length, 0) <= 12000;
  if (useAll)
    for (const p of smallPages)
      scores.set(`${p.documentId}:${p.revision}:${p.page}`, { ...p, score: 1 });
  let characters = 0;
  const selected: LibrarySource[] = [];
  for (const candidate of [...scores.values()].sort(
    (a, b) =>
      b.score - a.score ||
      a.documentId.localeCompare(b.documentId) ||
      a.page - b.page,
  )) {
    if (selected.length >= 8) break;
    const page = await db.qADocumentPage.findFirst({
      where: {
        shop,
        documentId: candidate.documentId,
        revision: candidate.revision,
        page: candidate.page,
        readable: true,
      },
      select: { text: true, page: true },
    });
    if (!page || characters + page.text.length > 12000) continue;
    const doc = docs.find((d) => d.id === candidate.documentId)!;
    characters += page.text.length;
    selected.push({
      id: `${doc.id}:${doc.revision}:${page.page}`,
      documentId: doc.id,
      revision: doc.revision,
      fileName: doc.fileName,
      sha256: doc.sha256,
      page: page.page,
      text: page.text,
    });
  }
  return {
    sources: selected,
    retrieval: {
      method: "indexed_library_keywords",
      documentsSearched: docs.length,
      totalPages,
      selectedPages: selected.length,
      contextCharacters: characters,
      complete: selected.length === totalPages,
    },
  };
}
export async function processLibraryWork(
  shop: string,
  provider: LibraryProvider,
) {
  const now = new Date();
  await db.qALibraryQuestion.deleteMany({ where: { expiresAt: { lte: now } } });
  await db.qALibraryQuestion.updateMany({
    where: { shop, status: "running", leaseUntil: { lt: now } },
    data: {
      status: "failed",
      leaseToken: null,
      leaseUntil: null,
      resultJson: JSON.stringify({
        error:
          "Processing was interrupted. Retest explicitly; paid AI calls are not automatically repeated.",
      }),
    },
  });
  const q = await db.qALibraryQuestion.findFirst({
    where: { shop, status: "queued" },
    orderBy: { createdAt: "asc" },
    include: { sources: { select: { documentId: true, revision: true } } },
  });
  if (!q) return;
  const token = randomUUID();
  if (
    !(
      await db.qALibraryQuestion.updateMany({
        where: { id: q.id, shop, status: "queued" },
        data: {
          status: "running",
          leaseToken: token,
          leaseUntil: new Date(Date.now() + 600000),
        },
      })
    ).count
  )
    return;
  try {
    const retrieved = await retrieveLibraryEvidence(
      shop,
      q.sources,
      q.question,
    );
    const stillOwned = await db.qALibraryQuestion.findFirst({
      where: {
        id: q.id,
        shop,
        status: "running",
        leaseToken: token,
        leaseUntil: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!stillOwned) return;
    const raw = retrieved.sources.length
      ? await provider(q.question, retrieved.sources)
      : {
          answer:
            "No matching passages were found. Specify a product or supplier, or inspect the original documents.",
          status: "insufficient_evidence",
          verdict: "needs_review",
          evidence: [],
        };
    const answer = retrieved.retrieval.complete
      ? raw
      : {
          ...raw,
          verdict: "needs_review",
          explanation:
            "Only selected passages were checked. This draft does not claim complete library coverage; review the cited sources.",
        };
    await db.$transaction(async (tx) => {
      const installed = await tx.qASettings.findUnique({ where: { shop } });
      if (!installed?.installed) return;
      const fresh = await tx.qADocument.count({
        where: {
          shop,
          status: "ready",
          sourceReviewedAt: { not: null },
          expiresAt: { gt: new Date() },
          OR: q.sources.map((r) => ({
            id: r.documentId,
            revision: r.revision,
          })),
        },
      });
      if (fresh !== q.sources.length)
        throw new DocumentInputError(
          "A source changed while the question ran. Retest after reviewing it.",
        );
      await tx.qALibraryQuestion.updateMany({
        where: { id: q.id, shop, status: "running", leaseToken: token, leaseUntil: { gt: new Date() } },
        data: {
          status: "complete",
          resultJson: JSON.stringify({
            ...answer,
            retrieval: retrieved.retrieval,
            sources: retrieved.sources,
          }),
          leaseToken: null,
          leaseUntil: null,
          finishedAt: new Date(),
        },
      });
    }, documentTransactionOptions);
  } catch (error) {
    const failure = documentFailure(error);
    await db.qALibraryQuestion.updateMany({
      where: { id: q.id, shop, leaseToken: token },
      data: {
        status: "failed",
        resultJson: JSON.stringify({
          error:
            error instanceof DocumentInputError
              ? error.message
              : `[${failure.code}] Library question failed. No pass is claimed.`,
        }),
        leaseToken: null,
        leaseUntil: null,
        finishedAt: new Date(),
      },
    });
  }
}
export async function libraryDashboard(shop: string, after?: string) {
  const readySources = await db.qADocument.count({
    where: {
      shop,
      status: "ready",
      sourceReviewedAt: { not: null },
      expiresAt: { gt: new Date() },
    },
  });
  const questions = await db.qALibraryQuestion.findMany({
    where: { shop, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    take: 21,
    ...(after ? { cursor: { id: after }, skip: 1 } : {}),
  });
  return {
    readySources,
    questions: questions.slice(0, 20),
    hasMore: questions.length > 20,
  };
}
