import type { ProductAnswer, ProductFact } from "./types";
export type ProductQuestion = {
  id: string;
  question: string;
  expectedProductHandles: string[];
  expectedVariantOptions?: Record<string, string>;
  expectedBehavior?: string;
};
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
    if (!match.evidence.length) review.push("No source values cited.");
    for (const e of match.evidence) {
      const haystack = JSON.stringify(p).toLowerCase();
      let structural = false;
      if (Object.hasOwn(p, e.field)) {
        try {
          structural =
            JSON.stringify(JSON.parse(e.value)) ===
            JSON.stringify(p[e.field as keyof ProductFact]);
        } catch {}
      }
      if (
        !e.value.trim() ||
        (!haystack.includes(e.value.toLowerCase()) && !structural)
      )
        review.push("A cited value needs source review.");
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
