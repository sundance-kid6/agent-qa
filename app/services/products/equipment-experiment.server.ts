import { createHash } from "node:crypto";
import { z } from "zod";
import type { ProductFact, ProductAnswer, ProductProbe } from "./types";
import {
  productAnswerSchema,
  MODEL_DEFAULT,
  PRODUCT_MODEL_INSTRUCTION,
} from "./model.server";
const value = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.array(z.string()),
]);
export const equipmentExperimentSchema = z.object({
  version: z.string().min(1),
  products: z
    .array(
      z.object({
        sku: z.string().min(1),
        title: z.string().min(1),
        sourceText: z.string().min(1),
        variants: z.array(
          z.object({
            sku: z.string(),
            barcode: z.string(),
            price: z.string(),
            options: z.record(z.string(), z.string()),
          }),
        ),
        facts: z.array(
          z.object({
            field: z.string().regex(/^specs\.[a-z0-9_]+$/),
            value,
            quote: z.string().min(1),
            sourceUrl: z.string().url().startsWith("https://"),
          }),
        ),
      }),
    )
    .min(1)
    .max(50),
  questions: z
    .array(
      z.object({
        id: z.string().min(1),
        query: z.string().min(1),
        expectedSkus: z.array(z.string()),
        allowNoMatches: z.boolean(),
      }),
    )
    .min(1)
    .max(100),
  review: z.object({
    status: z.enum(["pending", "approved"]),
    reviewer: z.string().nullable(),
    reviewedAt: z.string().nullable(),
    contentHash: z.string().nullable(),
    openDecisions: z.array(z.string()),
  }),
});
export type EquipmentExperiment = z.infer<typeof equipmentExperimentSchema>;
export function experimentHash(x: EquipmentExperiment) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: x.version,
        products: x.products,
        questions: x.questions,
      }),
    )
    .digest("hex");
}
export function checkExperiment(x: EquipmentExperiment) {
  const errors: string[] = [];
  const normalized = (s: string) => s.trim().toLowerCase();
  const products = new Set(x.products.map((p) => normalized(p.sku)));
  if (products.size !== x.products.length)
    errors.push("Duplicate product IDs.");
  if (new Set(x.questions.map((q) => q.id)).size !== x.questions.length)
    errors.push("Duplicate question IDs.");
  if (
    x.review.status !== "approved" ||
    !x.review.reviewer?.trim() ||
    !x.review.reviewedAt ||
    !Number.isFinite(Date.parse(x.review.reviewedAt))
  )
    errors.push("Source and expected-match review is not approved.");
  if (!x.products.some((p) => p.facts.length))
    errors.push("No reviewed structured facts have been supplied.");
  if (x.review.openDecisions.length)
    errors.push("Open source or query decisions remain.");
  if (x.review.contentHash !== experimentHash(x))
    errors.push("Reviewed content hash is absent or stale.");
  for (const p of x.products) {
    if (new Set(p.facts.map((f) => f.field)).size !== p.facts.length)
      errors.push(`${p.sku}: duplicate structured field.`);
    for (const fact of p.facts)
      if (!p.sourceText.includes(fact.quote))
        errors.push(
          `${p.sku}: evidence quote for ${fact.field} is absent from the shared source text.`,
        );
  }
  for (const q of x.questions) {
    if (q.expectedSkus.some((s) => !products.has(normalized(s))))
      errors.push(`${q.id}: expected product is absent.`);
    if (new Set(q.expectedSkus.map(normalized)).size !== q.expectedSkus.length)
      errors.push(`${q.id}: duplicate expected matches.`);
    if (!q.expectedSkus.length && !q.allowNoMatches)
      errors.push(
        `${q.id}: empty expectations require explicit negative-case review.`,
      );
  }
  return errors;
}
export function buildExperimentInput(
  x: EquipmentExperiment,
  arm: "baseline" | "enriched",
): ProductFact[] {
  return x.products.map((p) => ({
    handle: p.sku.trim().toLowerCase(),
    title: p.title,
    descriptionHtml: p.sourceText,
    vendor: "",
    productType: "",
    variants: p.variants.length
      ? p.variants
      : [{ sku: p.sku, barcode: "", price: "", options: {} }],
    metafields:
      arm === "baseline"
        ? {}
        : Object.fromEntries(
            p.facts.map((f) => [
              f.field,
              Array.isArray(f.value)
                ? JSON.stringify(f.value)
                : String(f.value),
            ]),
          ),
  }));
}
export function scoreExperimentAnswer(
  q: EquipmentExperiment["questions"][number],
  answer: ProductAnswer,
) {
  const expected = q.expectedSkus.map((s) => s.trim().toLowerCase()).sort(),
    actual = answer.matches.map((m) => m.handle.trim().toLowerCase()).sort();
  const distinct = new Set(actual).size === actual.length;
  const statusConsistent = expected.length
    ? answer.status === "matched"
    : q.allowNoMatches && answer.status === "no_matches";
  return {
    correct:
      distinct &&
      statusConsistent &&
      JSON.stringify(expected) === JSON.stringify(actual),
    expected,
    actual,
    scope: "exact_SKU_set_only" as const,
  };
}
export type EquipmentResult = {
  arm: "baseline" | "enriched";
  questionId: string;
  question: string;
  transport: "answered" | "error";
  answer: ProductAnswer | null;
  raw: unknown;
  elapsedMs: number;
  correct: boolean | null;
  error?: string;
};
type Probe = (
  question: string,
  products: ProductFact[],
) => Promise<ProductProbe>;
export async function runEquipmentComparison(
  input: EquipmentExperiment,
  probe: Probe,
  onResult?: (results: EquipmentResult[]) => Promise<void>,
) {
  const x = equipmentExperimentSchema.parse(input);
  const reasons = checkExperiment(x);
  const results: EquipmentResult[] = [];
  const identity = {
    datasetHash: experimentHash(x),
    model: process.env.QA_LOCAL_PRODUCT_MODEL || MODEL_DEFAULT,
    instructionHash: createHash("sha256")
      .update(PRODUCT_MODEL_INSTRUCTION)
      .digest("hex"),
    gradingScope:
      "exact_SKU_set_only; explanations and citations require separate review",
    questionCount: x.questions.length,
  };
  if (reasons.length)
    return {
      ...identity,
      status: "blocked" as const,
      reasons,
      modelCalls: 0,
      baselineAccuracy: null,
      enrichedAccuracy: null,
      upliftPercentagePoints: null,
      results,
    };
  for (const arm of ["baseline", "enriched"] as const) {
    const products = buildExperimentInput(x, arm);
    for (const q of x.questions) {
      const start = Date.now();
      try {
        const response = await probe(q.query, products);
        const answer = productAnswerSchema.parse(response.answer);
        results.push({
          arm,
          questionId: q.id,
          question: q.query,
          transport: "answered",
          answer,
          raw: response.raw,
          elapsedMs: response.elapsedMs,
          correct: scoreExperimentAnswer(q, answer).correct,
        });
      } catch (error) {
        results.push({
          arm,
          questionId: q.id,
          question: q.query,
          transport: "error",
          answer: null,
          raw: null,
          elapsedMs: Date.now() - start,
          correct: null,
          error: error instanceof Error ? error.message : "Inference failed",
        });
        if (onResult) await onResult([...results]);
        return {
          ...identity,
          status: "incomplete" as const,
          reasons: [
            "Inference failed. Partial records retained; no full-run accuracy claimed.",
          ],
          modelCalls: results.length,
          baselineAccuracy: null,
          enrichedAccuracy: null,
          upliftPercentagePoints: null,
          results,
        };
      }
      if (onResult) await onResult([...results]);
    }
  }
  const accuracy = (arm: string) =>
    results.filter((r) => r.arm === arm && r.correct).length /
    x.questions.length;
  const baselineAccuracy = accuracy("baseline"),
    enrichedAccuracy = accuracy("enriched");
  return {
    ...identity,
    status: "complete" as const,
    reasons: [],
    modelCalls: results.length,
    baselineAccuracy,
    enrichedAccuracy,
    upliftPercentagePoints: 100 * (enrichedAccuracy - baselineAccuracy),
    results,
  };
}
