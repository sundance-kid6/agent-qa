import type { TruthAdmin } from "../returns-truth.server";
export const proposedPlans = [
  { name: "Free", monthlyUSD: 0, runsPerMonth: 3 },
  { name: "Starter", monthlyUSD: 29, runsPerMonth: 30 },
  { name: "Monitor", monthlyUSD: 79, runsPerMonth: 120 },
];
export async function billingState(_admin: TruthAdmin) {
  if (process.env.QA_BILLING_ENABLED !== "1")
    return {
      enabled: false,
      allowed: true,
      name: "Development preview",
      reason: "No charges are active. Paid plans are proposals for review.",
    };
  // New Shopify App Pricing uses the Partner API subscription contract. Do not
  // unlock a plan using a URL parameter or the legacy Admin billing query.
  return {
    enabled: true,
    allowed: false,
    name: "Paid configuration pending",
    reason:
      "Approve and configure Shopify App Pricing and Partner API subscription verification before enabling paid access. No charge was created.",
  };
}
