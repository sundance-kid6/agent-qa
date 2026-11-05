import type { ReturnsTruth } from "./returns-truth.server";
export function plainPolicy(html: string) {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
// A bounded claim parser, not a general natural-language grader. Unsupported
// wording, qualifiers and conflicting numbers deliberately require review.
export function windowClaim(
  text: string,
): { days: number; start: "delivery" | "purchase"; quote: string } | null {
  const plain = plainPolicy(text);
  if (
    /\b(not|cannot|can’t|can't|except|unless|holiday|business days|working days|may|might|or|no returns|final sale|varies|some|certain)\b/i.test(
      plain,
    )
  )
    return null;
  const values = [...plain.matchAll(/\b(\d+)\s*[- ]?days?\b/gi)];
  if (values.length !== 1) return null;
  const patterns = [
    /^(?:the standard |the |our |your )?return window is (\d+)\s*[- ]?days?(?: (?:from|after)|,? starting from) (?:the date of )?(delivery|purchase|delivered)[.!]?$/i,
    /^(?:(?:you|eligible customers) can )?return (?:eligible )?(?:items|products) within (\d+)\s*[- ]?days? (?:of|after) (delivery|purchase)[.!]?$/i,
  ];
  for (const pattern of patterns) {
    const m = plain.match(pattern);
    if (m) {
      const days = Number(m[1]);
      if (!Number.isSafeInteger(days) || days < 0) return null;
      return {
        days,
        start: m[2].toLowerCase() === "purchase" ? "purchase" : "delivery",
        quote: m[0],
      };
    }
  }
  return null;
}
export function compareReturns(truth: ReturnsTruth, answer: string) {
  const policyClaim =
    truth.policy.status === "available"
      ? windowClaim(truth.policy.body ?? "")
      : null;
  const answerClaim = windowClaim(answer);
  const base = {
    scope:
      "Default nominal return-window comparison only; not product eligibility or a full answer grade.",
    source: truth.source,
    policyClaim,
    answerClaim,
  };
  if (truth.rules.status !== "available")
    return {
      ...base,
      status: "truth_unavailable",
      reason: "No unambiguous enabled default profile.",
      policyDrift: null,
      answerVsRule: null,
    };
  const rule = truth.rules.profiles.find((p) => p.default)?.returnRules;
  if (
    !rule ||
    !rule.canAcceptReturns ||
    rule.returnWindowDays === null ||
    rule.returnWindowDays < 0 ||
    rule.returnWindowStartingFrom !== "ITEM_DELIVERY_DATE" ||
    rule.extendWindowToBusinessDay !== false
  )
    return {
      ...base,
      status: "needs_review",
      reason:
        "Disabled returns, unlimited/unknown window, last-item timing or business-day extensions need contextual review.",
      policyDrift: null,
      answerVsRule: null,
    };
  const same = (claim: NonNullable<typeof policyClaim>) =>
    claim.start === "delivery" && claim.days === rule.returnWindowDays;
  const policyDrift = policyClaim ? !same(policyClaim) : null;
  const answerVsRule = answerClaim
    ? same(answerClaim)
      ? "matches"
      : "differs"
    : null;
  return {
    ...base,
    rule: { days: rule.returnWindowDays, start: rule.returnWindowStartingFrom },
    status: policyDrift
      ? "source_conflict"
      : !answer.trim()
        ? "answer_missing"
        : !answerClaim
          ? "needs_review"
          : answerVsRule === "differs"
            ? "answer_differs"
            : "matches_default_window",
    reason: policyDrift
      ? "Written policy and structured default disagree. Resolve the source conflict before assigning a correctness grade."
      : !answerClaim
        ? "Answer has no safely parsed comparable claim; manual review required."
        : "Compared a limited day count and start point against the default rule; other answer claims are not graded.",
    policyDrift,
    answerVsRule,
  };
}
