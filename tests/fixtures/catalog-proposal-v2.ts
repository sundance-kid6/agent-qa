const productId = "gid://shopify/Product/1";
export function draft(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: "catalog-proposal-v2",
    productId,
    productTitle: "Prep table",
    variantId: null,
    variantTitle: null,
    target: { kind: "product_field", field: "title" },
    label: "Product title",
    expectedBefore: "Table",
    proposedValue: "208V prep table",
    evidence: {
      source: "store_description",
      location: "description",
      quote: "208V",
    },
    snapshotHash: "a".repeat(64),
    reason: "Make the supplied specification clear.",
    impact: "high",
    impactReason: "Missing electrical specification in title.",
    confidence: 0.92,
    confidenceReason: "Exact value appears in source, not calibrated.",
    ...overrides,
  };
}
