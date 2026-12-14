import { z } from "zod";

export class DocumentInputError extends Error {}

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 5;
export const MAX_DOCUMENTS = 100;
export const MAX_DOCUMENT_BATCH_FILES = 5;
export const DOCUMENT_RETENTION_DAYS = 30;
export const documentModelSchema = z.object({
  sku: z.string().min(1).max(100),
  page: z.number().int().min(1).max(MAX_DOCUMENT_PAGES),
  quote: z.string().min(5).max(1000),
});
export const extractionSchema = z.object({
  models: z.array(documentModelSchema).max(100).optional(),
  pages: z
    .array(
      z.object({
        page: z.number().int().min(1).max(MAX_DOCUMENT_PAGES),
        text: z.string().max(8000),
        readable: z.boolean(),
      }),
    )
    .min(1)
    .max(MAX_DOCUMENT_PAGES),
  facts: z
    .array(
      z.object({
        sku: z.string().min(1).max(100),
        field: z.enum([
          "voltage",
          "electrical_phase",
          "btu_per_hour",
          "amperage",
          "wattage",
          "nema_plug",
          "dimensions",
          "clearance",
          "gas_type",
          "certification",
          "other",
        ]),
        value: z.string().min(1).max(200),
        unit: z.string().max(40),
        page: z.number().int().min(1).max(MAX_DOCUMENT_PAGES),
        quote: z.string().min(5).max(1000),
      }),
    )
    .max(100),
  warnings: z.array(z.string().max(500)).max(20),
});
export type DocumentExtraction = z.infer<typeof extractionSchema>;
export const documentAnswerSchema = z.object({
  answer: z.string().min(5).max(2500),
  status: z.enum(["answered", "insufficient_evidence", "conflict"]),
  evidence: z
    .array(
      z.object({
        page: z.number().int().min(1).max(MAX_DOCUMENT_PAGES),
        quote: z.string().min(5).max(1500),
      }),
    )
    .max(8),
});
export type DocumentAnswer = z.infer<typeof documentAnswerSchema>;
export function documentModels(extraction: DocumentExtraction) {
  return [...new Set([
    ...(extraction.models ?? []).map(m => m.sku),
    ...extraction.facts.map(f => f.sku),
  ])];
}
export function validateUpload(
  name: string,
  declaredMime: string,
  bytes: Uint8Array,
) {
  if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES)
    throw new DocumentInputError("Choose a non-empty file up to 5 MB.");
  const data = Buffer.from(bytes);
  const mimeType =
    data.subarray(0, 5).toString() === "%PDF-"
      ? "application/pdf"
      : data
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? "image/png"
        : data[0] === 255 && data[1] === 216 && data[2] === 255
          ? "image/jpeg"
          : null;
  const extension = name.split(".").pop()?.toLowerCase();
  if (
    !mimeType ||
    (declaredMime && declaredMime !== mimeType) ||
    (mimeType === "application/pdf"
      ? extension !== "pdf"
      : mimeType === "image/png"
        ? extension !== "png"
        : !["jpg", "jpeg"].includes(extension ?? ""))
  )
    throw new DocumentInputError(
      "Upload a PDF, JPG or PNG whose file contents match its type.",
    );
  const fileName = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\x00-\x1f\x7f]/g, "")
    .slice(0, 150);
  return { fileName, mimeType };
}
export function validateExtraction(raw: unknown, pageCount: number) {
  const parsed = extractionSchema.parse(raw);
  if (
    parsed.pages.length !== pageCount ||
    new Set(parsed.pages.map((p) => p.page)).size !== pageCount ||
    parsed.pages.some((p) => p.page > pageCount)
  )
    throw new DocumentInputError("Extraction did not account for every page.");
  if (parsed.pages.reduce((n, p) => n + p.text.length, 0) > 20000)
    throw new DocumentInputError("Document text exceeds the review limit.");
  for (const fact of parsed.facts) {
    const page = parsed.pages.find((p) => p.page === fact.page);
    if (
      !page?.readable ||
      !page.text.includes(fact.quote) ||
      !fact.quote.includes(fact.value) ||
      (fact.unit && !fact.quote.includes(fact.unit))
    )
      throw new DocumentInputError(
        "A specification does not match its source page and value.",
      );
  }
  return parsed;
}

// Match only whitespace differences, then save the actual source substring.
// Numbers, punctuation, case, units and page associations remain unchanged.
export function documentSourceSpan(source: string, candidate: string) {
  const tokens = candidate.trim().split(/\s+/u);
  if (!candidate.trim()) return null;
  const pattern = tokens
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  return source.match(new RegExp(pattern, "u"))?.[0] ?? null;
}

export function prepareExtraction(raw: unknown, pageCount: number) {
  const parsed = extractionSchema.parse(raw);
  // Page accounting and bounds must pass even when individual facts are omitted.
  validateExtraction({ ...parsed, facts: [] }, pageCount);
  const facts: DocumentExtraction["facts"] = [];
  for (const fact of parsed.facts) {
    const page = parsed.pages.find((p) => p.page === fact.page);
    const quote = page?.readable ? documentSourceSpan(page.text, fact.quote) : null;
    const value = quote ? documentSourceSpan(quote, fact.value) : null;
    const unit = quote && fact.unit ? documentSourceSpan(quote, fact.unit) : "";
    if (quote && value && unit !== null && quote.length <= 1000 &&
        value.length <= 200 && unit.length <= 40) {
      facts.push({ ...fact, quote, value, unit });
    }
  }
  const models = (parsed.models ?? []).flatMap(model => {
    const page = parsed.pages.find(p => p.page === model.page && p.readable);
    const quote = page && documentSourceSpan(page.text, model.quote);
    return quote && quote.length <= 1000 && documentSourceSpan(quote, model.sku)
      ? [{ ...model, quote }] : [];
  });
  const omitted = parsed.facts.length - facts.length;
  const warnings = omitted
    ? [`${omitted} extracted facts could not be verified and were omitted. Check the original document for missing information.`, ...parsed.warnings].slice(0, 20)
    : parsed.warnings;
  return validateExtraction({ ...parsed, models, facts, warnings }, pageCount);
}
export function validateDocumentAnswer(
  raw: unknown,
  extraction: DocumentExtraction,
  sku: string,
) {
  const parsed = documentAnswerSchema.parse(raw);
  if (sku && !documentModels(extraction).includes(sku))
    throw new DocumentInputError("Choose a model found in this document.");
  if (parsed.status === "answered" && !parsed.evidence.length)
    throw new DocumentInputError("An answer needs source evidence.");
  for (const evidence of parsed.evidence) {
    const page = extraction.pages.find((p) => p.page === evidence.page);
    const quote = page?.readable ? documentSourceSpan(page.text, evidence.quote) : null;
    if (!quote || quote.length > 1500)
      throw new DocumentInputError(
        "The answer contains an unsupported source quote.",
      );
    evidence.quote = quote;
  }
  if (sku && parsed.evidence.length) {
    const anchored = parsed.evidence.some(e =>
      documentSourceSpan(e.quote, sku) || extraction.facts.some(f =>
        f.sku === sku && f.page === e.page &&
        (f.quote.includes(e.quote) || e.quote.includes(f.quote))));
    if (!anchored) throw new DocumentInputError(
      "The source quote is not tied to the selected model. Include its name and surrounding source text.");
  }
  return parsed;
}
