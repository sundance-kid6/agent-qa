import { isDeepStrictEqual } from "node:util";
import type { ProductAnswer, ProductFact } from "./types";
export type ProductQuestion = {
  id: string;
  question: string;
  expectedProductHandles: string[];
  expectedVariantOptions?: Record<string, string>;
  expectedBehavior?: string;
};
// Evidence must resolve to a supplied field, never a value elsewhere in the product.
function evidenceValue(
  product: ProductFact,
  path: string,
  options: Record<string, string>,
): unknown {
  const normalized = path
    .replace(/^product\./, "")
    .replace(/\[(\d+)\]/g, ".$1");
  const eligible = product.variants.filter((v) =>
    Object.entries(options).every(([key, value]) => v.options[key] === value),
  );
  if (["sku", "barcode", "price"].includes(normalized))
    return eligible.length === 1
      ? eligible[0][normalized as "sku" | "barcode" | "price"]
      : undefined;
  const indexed = normalized.match(/^variants\.(\d+)\./);
  if (
    indexed &&
    Object.keys(options).length &&
    !eligible.includes(product.variants[Number(indexed[1])])
  )
    return undefined;
  let value: unknown = product;
  const parts = normalized.split(".");
  for (let i = 0; i < parts.length; i++) {
    if (!value || typeof value !== "object") return undefined;
    const remaining = parts.slice(i).join(".");
    if (!Array.isArray(value) && Object.hasOwn(value, remaining))
      return (value as Record<string, unknown>)[remaining];
    const key = parts[i];
    if (Array.isArray(value) && !/^\d+$/.test(key)) return undefined;
    if (!Object.hasOwn(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}
function supportedQuote(source: unknown, field: string, quote: string) {
  if (source === undefined || !quote.trim()) return false;
  if (source !== null && typeof source === "object") {
    try {
      return isDeepStrictEqual(JSON.parse(quote), source);
    } catch {
      return false;
    }
  }
  if (typeof source !== "string") return String(source) === quote.trim();
  if (field.replace(/^product\./, "") === "descriptionHtml")
    return source
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .includes(quote.trim().replace(/\s+/g, " "));
  return source.trim() === quote.trim();
}
export function evaluateProductAnswer(
  question: ProductQuestion,
  answer: ProductAnswer,
  products: ProductFact[],
) {
  const expected = [...question.expectedProductHandles].sort(),
    actual = answer.matches.map((m) => m.handle).sort();
  const issues: string[] = [],
    review: string[] = [];
  if (JSON.stringify(expected) !== JSON.stringify(actual))
    issues.push(
      "Returned product set differs from the fixed fixture expectation.",
    );
  if (new Set(actual).size !== actual.length)
    issues.push("Duplicate product returned.");
  if (
    answer.status !==
    (question.expectedBehavior === "insufficient_evidence"
      ? "insufficient_evidence"
      : "matched")
  )
    issues.push("Answer status differs from the fixture expectation.");
  for (const match of answer.matches) {
    const p = products.find((p) => p.handle === match.handle);
    if (!p) {
      issues.push("Product is not in the captured sample.");
      continue;
    }
    for (const [key, value] of Object.entries(
      question.expectedVariantOptions ?? {},
    ))
      if (match.variantOptions[key] !== value)
        issues.push("Incorrect requested variant option.");
    if (
      !p.variants.some((v) =>
        Object.entries(match.variantOptions).every(
          ([key, value]) => v.options[key] === value,
        ),
      )
    )
      issues.push(
        "Returned variant options do not exist in the source product.",
      );
    if (!match.evidence.length) review.push("No source values cited.");
    for (const e of match.evidence) {
      const source = evidenceValue(p, e.field, match.variantOptions);
      if (!supportedQuote(source, e.field, e.value))
        review.push(
          "A cited value does not match its claimed source field or selected variant.",
        );
    }
  }
  return {
    verdict: issues.length
      ? "wrong"
      : review.length
        ? "needs_review"
        : "correct",
    explanation:
      [...issues, ...review].join(" ") ||
      "Matches the author-labelled demo fixture and available source values. Independent review is pending.",
  };
}
