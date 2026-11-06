export type ProposedProduct = {
  sku: string;
  proposedMetafields: Record<string, unknown>;
};
export type ProposedQuestion = {
  qid: string;
  query: string;
  expected_sku_ids: string[];
  required_metafields: Record<string, unknown>;
};
export type DatasetIssue = {
  questionId: string;
  sku?: string;
  field?: string;
  kind: string;
  message: string;
};
export function compareCriterion(
  actual: unknown,
  expected: unknown,
): "match" | "mismatch" | "unknown" {
  if (actual === undefined || actual === null) return "unknown";
  if (expected === "SORT_ASC" || expected === "SORT_DESC")
    return typeof actual === "number" ? "match" : "unknown";
  if (
    typeof expected === "object" &&
    expected !== null &&
    !Array.isArray(expected)
  ) {
    for (const [operator, bound] of Object.entries(expected)) {
      if (operator === "$in") {
        if (!Array.isArray(bound)) return "unknown";
        const values = Array.isArray(actual) ? actual : [actual];
        if (!values.some((v) => bound.includes(v))) return "mismatch";
        continue;
      }
      if (
        !["$lt", "$lte", "$gt", "$gte"].includes(operator) ||
        typeof actual !== "number" ||
        typeof bound !== "number"
      )
        return "unknown";
      if (
        !(operator === "$lt"
          ? actual < bound
          : operator === "$lte"
            ? actual <= bound
            : operator === "$gt"
              ? actual > bound
              : actual >= bound)
      )
        return "mismatch";
    }
    return "match";
  }
  return actual === expected ? "match" : "mismatch";
}
export function auditEquipmentDataset(
  products: ProposedProduct[],
  questions: ProposedQuestion[],
) {
  const issues: DatasetIssue[] = [];
  const rows = [];
  if (new Set(products.map((p) => p.sku)).size !== products.length)
    throw new Error("Duplicate product IDs.");
  if (new Set(questions.map((q) => q.qid)).size !== questions.length)
    throw new Error("Duplicate question IDs.");
  for (const q of questions) {
    for (const sku of q.expected_sku_ids) {
      const product = products.find((p) => p.sku === sku);
      if (!product) {
        issues.push({
          questionId: q.qid,
          sku,
          kind: "unknown_sku",
          message: "Expected product is absent from the dataset.",
        });
        continue;
      }
      for (const [field, criterion] of Object.entries(q.required_metafields)) {
        const outcome = compareCriterion(
          product.proposedMetafields[field],
          criterion,
        );
        if (outcome !== "match")
          issues.push({
            questionId: q.qid,
            sku,
            field,
            kind:
              outcome === "unknown"
                ? "missing_expected_fact"
                : "expected_match_contradicts_criterion",
            message:
              outcome === "unknown"
                ? "The expected product lacks the structured fact required by this question."
                : "The expected product fails a predicate in the supplied fixture.",
          });
      }
    }
    for (const [field, criterion] of Object.entries(q.required_metafields)) {
      if (
        typeof criterion !== "object" ||
        criterion === null ||
        Array.isArray(criterion)
      )
        continue;
      const c = criterion as Record<string, unknown>;
      if (
        (/\bunder\b/i.test(q.query) && "$lte" in c) ||
        (/\bover\b/i.test(q.query) && "$gte" in c)
      )
        issues.push({
          questionId: q.qid,
          field,
          kind: "boundary_wording_review",
          message:
            "Strict under/over wording is paired with an inclusive predicate. Confirm the intended boundary.",
        });
      if (/voltage$/.test(field) && /\b\d+\s*v\b/i.test(q.query))
        issues.push({
          questionId: q.qid,
          field,
          kind: "voltage_requirement_widened",
          message:
            "An explicit voltage query is paired with a range. Electrical compatibility must not be inferred from that range.",
        });
    }
    let matches = products.filter((p) =>
      Object.entries(q.required_metafields).every(
        ([f, c]) => compareCriterion(p.proposedMetafields[f], c) === "match",
      ),
    );
    for (const [field, sort] of Object.entries(q.required_metafields))
      if (["SORT_ASC", "SORT_DESC"].includes(String(sort)) && matches.length) {
        const values = matches.map((p) => Number(p.proposedMetafields[field]));
        const target =
          sort === "SORT_ASC" ? Math.min(...values) : Math.max(...values);
        matches = matches.filter((p) => p.proposedMetafields[field] === target);
      }
    rows.push({
      questionId: q.qid,
      proposedExpected: q.expected_sku_ids,
      knownPredicateMatches: matches.map((p) => p.sku),
      issueCount: issues.filter((i) => i.questionId === q.qid).length,
    });
  }
  return {
    status: "requires_source_and_human_review",
    productCount: products.length,
    questionCount: questions.length,
    issues,
    rows,
    accuracy: null,
  };
}
