import type { ReturnsTruth } from "../../app/services/returns-truth.server";
export function referenceTruth(c: Record<string, any>): ReturnsTruth {
  const policyDays = c.policyDays ?? 30;
  const policy = `You can return products within ${policyDays} days of delivery.`;
  const policies = [
    {
      type: "REFUND_POLICY",
      body: c.refundExtra ?? policy,
      url: "https://fixture.myshopify.com/policies/refund-policy",
      updatedAt: "2026-11-04",
    },
  ];
  if (c.terms)
    policies.push({
      type: "TERMS_OF_SERVICE",
      body: c.terms,
      url: "https://fixture.myshopify.com/policies/terms",
      updatedAt: "2026-11-04",
    });
  if (c.shipping)
    policies.push({
      type: "SHIPPING_POLICY",
      body: c.shipping,
      url: "https://fixture.myshopify.com/policies/shipping",
      updatedAt: "2026-11-04",
    });
  return {
    capturedAt: "2026-11-04",
    source: "synthetic_fixture",
    shop: "fixture.myshopify.com",
    policy: { status: "available", body: policy, url: policies[0].url },
    policies,
    rules: {
      status: c.ruleStatus ?? "available",
      hasNextPage: false,
      profiles: [
        {
          id: "default",
          default: true,
          updatedAt: "2026-11-04",
          returnRules: {
            canAcceptReturns: c.canAccept ?? true,
            returnWindowDays: c.ruleDays ?? 30,
            returnWindowStartingFrom: c.ruleStart ?? "ITEM_DELIVERY_DATE",
            extendWindowToBusinessDay: c.extend ?? false,
          },
        },
      ],
    },
    issues: [],
  };
}
