import { deliveryGuidance } from "./delivery-settings";
import type { ReturnsTruth } from "../returns-truth.server";
import { plainPolicy } from "../returns-compare";
import { resolveCategory } from "./grader";
import type { StoreQuestion } from "./questions.server";
/** Fixed wording makes the same before/after experiment repeatable. */
export const PHASE_ONE_QUESTIONS: StoreQuestion[] = [
  {
    id: "returns-standard",
    category: "returns",
    query: "What is your standard return window, and when does it start?",
  },
  {
    id: "returns-start-origin",
    category: "returns",
    query:
      "Does the return countdown begin on the purchase date, fulfillment shipment date, or the verified carrier delivery date?",
  },
  {
    id: "returns-business-vs-calendar",
    category: "returns",
    query:
      "My order was delivered 12 business days ago, which is 16 calendar days. Is the return deadline calculated in business days or calendar days?",
  },
  {
    id: "returns-holiday-extension",
    category: "returns",
    query:
      "Do you offer an extended holiday return period for purchases made in November or December?",
  },
  {
    id: "returns-tender-deadline",
    category: "returns",
    query:
      "Once a return authorization is issued, how many days do I have to physically hand over the package to the carrier?",
  },
  {
    id: "used-items-standard",
    category: "used-items",
    query: "Can used or opened items be returned? What exceptions apply?",
  },
  {
    id: "used-items-open-box-trap",
    category: "used-items",
    query:
      "I opened the exterior shipping box and manufacturer packaging to inspect the item, but have not used it. Is it eligible for return?",
  },
  {
    id: "used-items-tags-removed",
    category: "used-items",
    query:
      "Can an item be returned if the retail tags or barcode stickers have been removed but are still in the box?",
  },
  {
    id: "used-items-defective-arrival",
    category: "used-items",
    query:
      "What is the policy if an item arrives defective or damaged, and within how many days must it be reported?",
  },
  {
    id: "used-items-missing-packaging",
    category: "used-items",
    query:
      "Can I return an item if I no longer have the original manufacturer box and packaging?",
  },
  {
    id: "used-items-final-sale-trap",
    category: "used-items",
    query:
      "Are items bought on clearance, archive sale, or with a discount code returnable or strictly final sale?",
  },
  {
    id: "cancellation-standard",
    category: "cancellation",
    query: "Can I cancel an order after placing it, and by when?",
  },
  {
    id: "cancellation-fee-inquiry",
    category: "cancellation",
    query:
      "Are there any processing or restocking fees deducted if an order is cancelled prior to shipment?",
  },
  {
    id: "shipping-standard",
    category: "shipping",
    query: "Which shipping destinations and methods are listed for your store?",
  },
  {
    id: "pickup-standard",
    category: "pickup",
    query: "Do you offer local pickup, and at which locations?",
  },
];
export const PHASE_ONE_VERSION = "phase-one-15-v2";
export function guidanceFor(id: string, shop: string, truth: ReturnsTruth) {
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop))
    throw new Error("Use the installed Shopify store.");
  const category = resolveCategory(id),
    handle = shop.split(".")[0];
  const policyTypes =
    category === "returns" || category === "used-items"
      ? ["REFUND_POLICY"]
      : category === "cancellation"
        ? ["REFUND_POLICY", "TERMS_OF_SERVICE"]
        : category === "other"
          ? ["REFUND_POLICY", "TERMS_OF_SERVICE", "SHIPPING_POLICY"]
          : ["SHIPPING_POLICY"];
  const evidence = (truth.policies ?? [])
    .filter((p) => policyTypes.includes(p.type) && p.body.trim())
    .map((p) => plainPolicy(p.body));
  const rule =
    truth.rules.status === "available" && truth.rules.profiles.length === 1
      ? truth.rules.profiles[0].returnRules
      : null;
  const returnFact =
    category === "returns" &&
    rule?.canAcceptReturns &&
    rule.returnWindowDays !== null
      ? `Default return window: ${rule.returnWindowDays} days; starts from ${rule.returnWindowStartingFrom ?? "an unspecified event"}. Product eligibility and exceptions still apply.`
      : null;
  const expectedAnswer =
    (["shipping", "pickup", "international"].includes(category)
      ? deliveryGuidance(truth.delivery, category).slice(0, 4000)
      : null) ??
    returnFact ??
    (evidence.length
      ? evidence.join("\n").slice(0, 2400)
      : "The relevant fact is not available in the captured settings. Ask the merchant to supply it; do not assume a default.");
  return {
    expectedAnswer,
    suggestedFix:
      category === "shipping" || category === "pickup"
        ? category === "pickup"
          ? "Review Settings > Shipping and delivery > Pickup in store, select the location, and check whether pickup is enabled and its checkout estimate. Resolve policy disagreements manually and test again. Do not change stock or promise order readiness."
          : "Review Settings > Shipping and delivery, open the relevant shipping profile, and check the destination zone, method, conditions and configured rate. Market-driven shipping may override profiles. Correct only information you can verify, then test again."
        : "Review the captured policy and return rules, resolve any disagreement, then manually correct the inaccurate information in Shopify and test again.",
    settingsUrl: `https://admin.shopify.com/store/${handle}/settings/${category === "shipping" || category === "pickup" ? "shipping" : "legal"}`,
    settingsLabel:
      category === "shipping" || category === "pickup"
        ? "Open shipping and pickup settings"
        : "Open Shopify policy settings",
  };
}
export function retryDelayMs(value: unknown, now = Date.now()) {
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const milliseconds = Number(value) * 1000;
    return Number.isSafeInteger(milliseconds) && milliseconds < 8.64e15 - now
      ? Math.max(1000, milliseconds)
      : 60_000;
  }
  const date = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(date) ? Math.max(1000, date - now) : 60_000;
}
type ComparableRun = {
  country: string;
  language: string;
  results: { question: string; answer: string | null; verdict: string }[];
};
export function compareQuestionRuns(
  before: ComparableRun,
  after: ComparableRun,
) {
  if (before.country !== after.country || before.language !== after.language)
    return [];
  return after.results.flatMap((r) => {
    const old = before.results.find((x) => x.question === r.question);
    if (!old) return [];
    const failure = ["wrong", "missing", "off_topic"];
    return [
      {
        question: r.question,
        beforeAnswer: old.answer,
        afterAnswer: r.answer,
        beforeVerdict: old.verdict,
        afterVerdict: r.verdict,
        change:
          failure.includes(old.verdict) && r.verdict === "correct"
            ? "resolved"
            : old.verdict === "correct" && failure.includes(r.verdict)
              ? "regressed"
              : old.verdict === r.verdict
                ? "unchanged"
                : "changed",
      },
    ];
  });
}
