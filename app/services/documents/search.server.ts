import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import db, { documentTransactionOptions } from "../../db.server";
import type { ExtractionRecord } from "./provider.server";
import { DocumentInputError, validateExtraction } from "./contract";

// No search service or embeddings required. Equality lookups use ordinary DB indexes.
const stop = new Set(
  "a an and are as at be by can do does for from has have how i in is it its may of on or that the this to was what when which who with you your".split(
    " ",
  ),
);
export function documentTerms(text: string) {
  return [
    ...new Set(
      (
        text.toLowerCase().match(/[\p{L}\p{N}]+(?:[-.][\p{L}\p{N}]+)*/gu) ?? []
      ).filter((t) => t.length <= 100 && !stop.has(t)),
    ),
  ];
}
export function queryTerms(question: string, sku = "") {
  const terms = documentTerms(`${sku} ${question}`);
  const groups = [
    ["product", "products", "model", "models", "catalog", "list"],
    [
      "fridge",
      "refrigerator",
      "refrigerators",
      "cold",
      "temperature",
      "controller",
    ],
    ["return", "returns", "refund", "refunds", "restocking", "rma"],
    ["shipping", "freight", "delivery", "delivered"],
    ["support", "capacity", "load", "lbs", "weight"],
    ["electric", "electrical", "voltage", "volt", "volts", "v"],
  ];
  for (const group of groups)
    if (group.some((t) => terms.includes(t))) terms.push(...group);
  return [...new Set(terms)].slice(0, 48);
}
function id(...parts: (string | number)[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
export async function writeDocumentIndex(
  tx: Prisma.TransactionClient,
  shop: string,
  documentId: string,
  revision: number,
  record: ExtractionRecord,
) {
  validateExtraction(record.extraction, record.extraction.pages.length);
  const scope = { shop, documentId, revision };
  // Rebuild only the current source. Audit answers keep their immutable source snapshot.
  await tx.qADocumentTerm.deleteMany({ where: { shop, documentId } });
  await tx.qADocumentFact.deleteMany({ where: { shop, documentId } });
  await tx.qADocumentProduct.deleteMany({ where: { shop, documentId } });
  await tx.qADocumentPage.deleteMany({ where: { shop, documentId } });
  await tx.qADocumentPage.createMany({
    data: record.extraction.pages.map((p) => ({
      ...scope,
      ...p,
      id: id(documentId, revision, "page", p.page),
    })),
  });
  const models = record.extraction.models ?? [];
  if (models.length)
    await tx.qADocumentProduct.createMany({
      data: models.map((p, i) => ({
        ...scope,
        ...p,
        id: id(documentId, revision, "model", i),
      })),
    });
  if (record.extraction.facts.length)
    await tx.qADocumentFact.createMany({
      data: record.extraction.facts.map((f, i) => ({
        ...scope,
        ...f,
        id: id(documentId, revision, "fact", i),
      })),
    });
  const terms = record.extraction.pages
    .filter((p) => p.readable)
    .flatMap((p) =>
      documentTerms(p.text).map((term) => ({
        ...scope,
        page: p.page,
        term,
        id: id(documentId, revision, p.page, term),
      })),
    );
  // Bounded batches also stay below SQLite's parameter limit in local development.
  for (let i = 0; i < terms.length; i += 100)
    await tx.qADocumentTerm.createMany({ data: terms.slice(i, i + 100) });
}
export const DOCUMENT_CONTEXT_CHARACTERS = 12000;
export async function retrieveDocumentEvidence(
  shop: string,
  documentId: string,
  revision: number,
  question: string,
  sku: string,
  original: ExtractionRecord,
) {
  const scope = { shop, documentId, revision };
  const count = await db.qADocumentPage.count({ where: scope });
  if (!count) {
    // Existing documents are upgraded without uploading or paying for extraction again.
    await db.$transaction(async (tx) => {
      const live = await tx.qADocument.findFirst({
        where: {
          id: documentId,
          shop,
          revision,
          status: "ready",
          expiresAt: { gt: new Date() },
        },
      });
      if (!live) throw new DocumentInputError("Stale source");
      await writeDocumentIndex(tx, shop, documentId, revision, original);
    }, documentTransactionOptions);
  }
  const matches = await db.qADocumentTerm.findMany({
    where: { ...scope, term: { in: queryTerms(question, sku) } },
    select: { page: true, term: true },
  });
  const scores = new Map<number, number>();
  for (const hit of matches)
    scores.set(hit.page, (scores.get(hit.page) ?? 0) + 1);
  // Product identity stays with product specifications, even for policy questions.
  if (sku) {
    const anchors = await db.qADocumentProduct.findMany({
      where: { ...scope, sku },
      select: { page: true },
    });
    const facts = await db.qADocumentFact.findMany({
      where: { ...scope, sku },
      select: { page: true },
    });
    for (const p of [...anchors, ...facts])
      scores.set(p.page, (scores.get(p.page) ?? 0) + 100);
  }
  const pages = await db.qADocumentPage.findMany({
    where: { ...scope, readable: true },
    select: { page: true, text: true, readable: true },
    orderBy: { page: "asc" },
  });
  const totalCharacters = pages.reduce((n, p) => n + p.text.length, 0);
  // Tiny documents retain all context: lexical search must not lose a return exception
  // or neighboring model on an already-small source. Larger sources use ranked pages.
  const ranked =
    totalCharacters <= DOCUMENT_CONTEXT_CHARACTERS
      ? pages
      : pages
          .filter((p) => scores.has(p.page))
          .sort(
            (a, b) =>
              (scores.get(b.page) ?? 0) - (scores.get(a.page) ?? 0) ||
              a.page - b.page,
          );
  let used = 0;
  const selected = ranked
    .filter((p) => {
      if (used + p.text.length > DOCUMENT_CONTEXT_CHARACTERS) return false;
      used += p.text.length;
      return true;
    })
    .sort((a, b) => a.page - b.page);
  const pageNumbers = selected.map((p) => p.page);
  const [facts, models] = await Promise.all([
    db.qADocumentFact.findMany({
      where: { ...scope, page: { in: pageNumbers } },
      select: {
        sku: true,
        field: true,
        value: true,
        unit: true,
        page: true,
        quote: true,
      },
    }),
    db.qADocumentProduct.findMany({
      where: { ...scope, page: { in: pageNumbers } },
      select: { sku: true, page: true, quote: true },
    }),
  ]);
  let factCharacters = 0;
  const boundedFacts = [...facts]
    .sort((a, b) => Number(b.sku === sku) - Number(a.sku === sku))
    .filter((f) => {
      const size = JSON.stringify(f).length;
      if (factCharacters + size > 5000) return false;
      factCharacters += size;
      return true;
    });
  const complete = selected.length === pages.length;
  return {
    record: {
      ...original,
      extraction: {
        ...original.extraction,
        pages: selected,
        facts: boundedFacts as ExtractionRecord["extraction"]["facts"],
        ...(models.length || original.extraction.models ? { models } : {}),
      },
    },
    retrieval: {
      method: "indexed_keywords" as const,
      scope: "selected_document" as const,
      documentId,
      revision,
      totalPages: pages.length,
      selectedPages: pageNumbers,
      contextCharacters: used,
      factCharacters,
      complete,
    },
  };
}
