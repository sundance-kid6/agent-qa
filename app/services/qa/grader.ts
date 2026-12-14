import { deliverySources } from "./delivery-settings";
import type { ReturnsTruth } from "../returns-truth.server";
import { compareReturns, plainPolicy } from "../returns-compare";

export const GRADER_VERSION = "policy-facts-v1";
export type Verdict =
  | "correct"
  | "wrong"
  | "missing"
  | "off_topic"
  | "needs_review"
  | "truth_unavailable"
  | "source_conflict"
  | "endpoint_error"
  | "skipped";
export type Grade = {
  verdict: Verdict;
  explanation: string;
  evidence: { source: string; quote: string }[];
  scope: string;
};
const scope =
  "Bounded policy fact check, not an overall store-readiness or shopping-agent ranking measurement.";
const result = (
  verdict: Verdict,
  explanation: string,
  evidence: Grade["evidence"] = [],
): Grade => ({ verdict, explanation, evidence, scope });
const uncertain =
  /\b(except|unless|may|might|varies|some|certain|depending|case.by.case|if|when|provided|but|however|actually|although)\b/i;
function uniqueBoolean(text: string, yes: RegExp, no: RegExp): boolean | null {
  if (uncertain.test(text)) return null;
  const y = yes.test(text),
    n = no.test(text);
  return y === n ? null : y;
}
function unused(text: string) {
  return uniqueBoolean(
    text,
    /\b(?:used) (?:items|products) (?:can be returned|are returnable|are accepted for returns)\b/i,
    /\b(?:items|products) must be unused\b|\b(?:used) (?:items|products) (?:cannot be returned|are not returnable|are not accepted for returns)\b/i,
  );
}
function international(text: string) {
  return uniqueBoolean(
    text,
    /(?:^|[.!?]\s*)(?:we |the store )?(?:ship|ships|deliver|delivers) to Canada\b/i,
    /\b(?:we |the store )?(?:do not|does not|don't|doesn't) (?:ship|deliver) to Canada\b/i,
  );
}
function cancellation(text: string): number | null {
  if (
    uncertain.test(text) ||
    /\b(cannot|can't|not|business|working)\b/i.test(text)
  )
    return null;
  const matches = [
    ...text.matchAll(
      /\b(?:orders? (?:can be |may be )?cancel(?:led|ed)|(?:you can )?cancel (?:your |an? )?order) within (\d+) hours?(?: of (?:purchase|placing (?:the |your )?order))?[.!]?/gi,
    ),
  ];
  if (matches.length !== 1) return null;
  // Extra numerical claims cannot be silently ignored.
  if ([...text.matchAll(/\b\d+\b/g)].length !== 1) return null;
  return Number(matches[0][1]);
}
function reference(truth: ReturnsTruth, types: string[]) {
  return (truth.policies ?? [])
    .filter((p) => types.includes(p.type) && p.body.trim())
    .map((p) => ({ source: p.url, quote: plainPolicy(p.body) }));
}
export function resolveCategory(id: string): string {
  if (id === "returns" || id.startsWith("returns")) return "returns";
  if (id === "used-items" || id.startsWith("used")) return "used-items";
  if (id === "cancellation" || id.startsWith("cancel")) return "cancellation";
  if (id === "shipping" || id.startsWith("ship")) return "shipping";
  if (id === "pickup" || id.startsWith("pickup")) return "pickup";
  if (
    id === "international" ||
    id.startsWith("international") ||
    id.startsWith("intl")
  )
    return "international";
  return id;
}

export function gradePolicyAnswer(
  id: string,
  answer: string | null,
  transport: string,
  truth: ReturnsTruth,
): Grade {
  const category = resolveCategory(id);
  if (transport === "empty_answer")
    return result("missing", "The endpoint returned no answer.");
  if (transport !== "answered_unverified")
    return result(
      transport === "skipped" ? "skipped" : "endpoint_error",
      "The endpoint did not supply an available answer. This is not a wrong-answer verdict.",
    );
  if (!answer?.trim()) return result("missing", "The tool returned no answer.");
  if (category === "returns") {
    const c = compareReturns(truth, answer);
    const evidence: Grade["evidence"] = [];
    if (c.policyClaim)
      evidence.push({
        source: truth.policy.url ?? "written refund policy",
        quote: c.policyClaim.quote,
      });
    if ("rule" in c)
      evidence.push({
        source: "Shopify default return rules",
        quote: JSON.stringify(c.rule),
      });
    const map: Record<string, Verdict> = {
      matches_default_window: "correct",
      answer_differs: "wrong",
      answer_missing: "missing",
    };
    return result(map[c.status] ?? (c.status as Verdict), c.reason, evidence);
  }
  // A source conflict also makes other refund-policy claims unsafe to auto-grade.
  if (
    category === "used-items" &&
    compareReturns(truth, "").status === "source_conflict"
  )
    return result(
      "source_conflict",
      "Resolve the refund policy/default rule conflict before grading related return answers.",
    );
  if (category === "shipping" || category === "pickup") {
    const config = deliverySources(truth.delivery, category);
    const written = reference(truth, ["SHIPPING_POLICY"]);
    const evidence = [
      ...written,
      ...config.map((s) => ({ source: s.source, quote: s.text })),
    ];
    return result(
      evidence.length ? "needs_review" : "truth_unavailable",
      "Compare the listed shipping or configured pickup facts with the captured settings. Basket charges, arrival promises, stock, hours and pickup readiness require additional context.",
      evidence,
    );
  }
  let evidence = reference(
    truth,
    category === "used-items"
      ? ["REFUND_POLICY"]
      : category === "cancellation"
        ? ["TERMS_OF_SERVICE", "REFUND_POLICY"]
        : ["SHIPPING_POLICY"],
  );
  if (category === "cancellation")
    evidence = evidence.filter((e) => /\bcancel/i.test(e.quote));
  if (!evidence.length)
    return result(
      "truth_unavailable",
      "No relevant written policy was available. No facts were inferred from its absence.",
    );
  const parse =
    category === "used-items"
      ? unused
      : category === "international"
        ? international
        : category === "cancellation"
          ? cancellation
          : null;
  if (!parse)
    return result(
      "needs_review",
      "This question needs a reviewed contextual assessment.",
      evidence,
    );
  const facts = evidence.map((e) => parse(e.quote)).filter((v) => v !== null);
  if (new Set(facts).size > 1)
    return result(
      "source_conflict",
      "Relevant policy sources disagree.",
      evidence,
    );
  if (!facts.length)
    return result(
      "needs_review",
      "The policy is available but does not contain an unambiguous supported statement.",
      evidence,
    );
  const actual = parse(plainPolicy(answer));
  if (actual === null)
    return result(
      "needs_review",
      "The answer contains unsupported wording, uncertainty or no comparable statement.",
      evidence,
    );
  return result(
    actual === facts[0] ? "correct" : "wrong",
    actual === facts[0]
      ? "The supported fact matches the written policy. Other claims are not graded."
      : "The supported fact contradicts the written policy.",
    evidence,
  );
}
export function summarize(grades: Grade[]) {
  const counts = Object.fromEntries(
    [
      "correct",
      "wrong",
      "missing",
      "off_topic",
      "needs_review",
      "truth_unavailable",
      "source_conflict",
      "endpoint_error",
      "skipped",
    ].map((v) => [v, grades.filter((g) => g.verdict === v).length]),
  );
  const graded =
    counts.correct + counts.wrong + counts.missing + counts.off_topic;
  return {
    version: GRADER_VERSION,
    total: grades.length,
    graded,
    coverage: grades.length ? Math.round((100 * graded) / grades.length) : 0,
    score: graded ? Math.round((100 * counts.correct) / graded) : null,
    counts,
    label:
      "Score applies only to graded facts. Review unknowns and coverage before drawing conclusions.",
  };
}
export function truthFingerprint(truth: ReturnsTruth) {
  return JSON.stringify({
    policy: truth.policy,
    policies: truth.policies?.map((p) => ({
      type: p.type,
      body: p.body,
      url: p.url,
    })),
    delivery: truth.delivery,
    rules: {
      status: truth.rules.status,
      profiles: truth.rules.profiles.map((p) => ({
        default: p.default,
        returnRules: p.returnRules,
      })),
      hasNextPage: truth.rules.hasNextPage,
    },
  });
}
