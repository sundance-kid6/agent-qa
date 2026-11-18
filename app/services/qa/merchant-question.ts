import { deliverySources } from "./delivery-settings";
import { z } from "zod";
import type { ReturnsTruth } from "../returns-truth.server";
import { compareReturns, plainPolicy } from "../returns-compare";
import type { Grade } from "./grader";
export const MERCHANT_QUESTION_TRIGGER = "merchant_question";
export const questionRequest = z.object({
  query: z.string().trim().min(5).max(1000),
  topic: z.enum([
    "returns",
    "cancellation",
    "shipping",
    "pickup",
    "international",
    "other",
  ]),
});
export function assessMerchantAnswer(
  topic: z.infer<typeof questionRequest>["topic"],
  answer: string | null,
  transport: string,
  truth: ReturnsTruth,
): Grade {
  const scope =
    "Merchant-authored question. No automatic correctness grade for free-form wording.";
  const result = (
    verdict: Grade["verdict"],
    explanation: string,
    evidence: Grade["evidence"] = [],
  ): Grade => ({ verdict, explanation, evidence, scope });
  if (transport === "empty_answer")
    return result("missing", "The store returned no answer.");
  if (transport !== "answered_unverified")
    return result(
      transport === "skipped" ? "skipped" : "endpoint_error",
      "The answer service was unavailable. This does not mean the store gave a wrong answer.",
    );
  if (!answer?.trim())
    return result("missing", "The store returned no answer.");
  const types =
    topic === "returns"
      ? ["REFUND_POLICY"]
      : topic === "cancellation"
        ? ["REFUND_POLICY", "TERMS_OF_SERVICE"]
        : topic === "other"
          ? ["REFUND_POLICY", "TERMS_OF_SERVICE", "SHIPPING_POLICY"]
          : ["SHIPPING_POLICY"];
  const evidence = (truth.policies ?? [])
    .filter((p) => types.includes(p.type) && p.body.trim())
    .map((p) => ({ source: p.url, quote: plainPolicy(p.body) }));
  if (topic === "returns") {
    if (!evidence.length && truth.policy.body?.trim())
      evidence.push({
        source: truth.policy.url ?? "Written refund policy",
        quote: plainPolicy(truth.policy.body),
      });
    if (truth.rules.status === "available")
      evidence.push({
        source: "Shopify default return rules",
        quote: JSON.stringify(truth.rules.profiles.map((p) => p.returnRules)),
      });
    if (compareReturns(truth, "").status === "source_conflict")
      return result(
        "source_conflict",
        "The written return policy and structured return rules disagree. Resolve that conflict before assessing this answer.",
        evidence,
      );
  }
  for (const source of deliverySources(truth.delivery, topic))
    evidence.push({ source: source.source, quote: source.text });
  if (!evidence.length)
    return result(
      "truth_unavailable",
      "No relevant policy evidence is available for this question. The answer has not been verified.",
    );
  return result(
    "needs_review",
    "Compare every claim in the answer with the evidence below. Free-form questions can include conditions that automatic checks do not cover. Shipping cost, delivery dates and pickup timing also require item, address and availability information.",
    evidence,
  );
}
