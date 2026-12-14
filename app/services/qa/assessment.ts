import { deliverySources } from "./delivery-settings";
import { z } from "zod";
import type { ReturnsTruth } from "../returns-truth.server";
import { plainPolicy } from "../returns-compare";
export type AssessmentSource = { id: string; text: string; source: string };
export function assessmentSources(
  truth: ReturnsTruth,
  topic: string,
): AssessmentSource[] {
  const types =
    topic === "returns" || topic === "used-items"
      ? ["REFUND_POLICY"]
      : topic === "cancellation"
        ? ["REFUND_POLICY", "TERMS_OF_SERVICE"]
        : topic === "other"
          ? ["REFUND_POLICY", "TERMS_OF_SERVICE", "SHIPPING_POLICY"]
          : ["SHIPPING_POLICY"];
  const sources = (truth.policies ?? [])
    .filter((p) => types.includes(p.type) && p.body.trim())
    .map((p, i) => ({
      id: `policy-${i}`,
      text: plainPolicy(p.body).slice(0, 10000),
      source: p.url,
    }));
  if (
    (topic === "returns" || topic === "used-items") &&
    truth.rules.status === "available"
  )
    for (const [i, p] of truth.rules.profiles.entries())
      if (p.default && p.returnRules)
        sources.push({
          id: `return-rule-${i}`,
          text: JSON.stringify(p.returnRules),
          source: "Shopify default return rules",
        });
  return [...sources, ...deliverySources(truth.delivery, topic)];
}
export const assessmentSchema = z.object({
  verdict: z.enum(["correct", "wrong", "missing", "off_topic", "needs_review"]),
  reason: z.string().min(10).max(1000),
  expectedAnswer: z.string().min(5).max(1800),
  suggestedFix: z.string().min(5).max(1000),
  confidence: z.number().min(0).max(1),
  evidence: z
    .array(
      z.object({ sourceId: z.string(), quote: z.string().min(5).max(1800) }),
    )
    .max(8),
});
export function validateAssessment(raw: unknown, sources: AssessmentSource[]) {
  const a = assessmentSchema.parse(raw);
  if (!sources.length) throw new Error("No source evidence");
  if (
    a.verdict !== "needs_review" &&
    (a.confidence < 0.95 || !a.evidence.length)
  )
    throw new Error("Insufficient evidence or confidence");
  for (const e of a.evidence)
    if (!sources.some((s) => s.id === e.sourceId && s.text.includes(e.quote)))
      throw new Error("Unsupported source quote");
  return a;
}

// Compare only explicit leading yes/no conclusions, never infer a decision from
// a number or from a phrase such as "not only" deeper in a conditional answer.
export function opposingConclusions(answer: string, expectedAnswer: string) {
  const decision = (text: string) => text.trim().match(/^(yes|no)\b[,.!:\s]/i)?.[1].toLowerCase();
  const actual = decision(answer), expected = decision(expectedAnswer);
  return Boolean(actual && expected && actual !== expected);
}
