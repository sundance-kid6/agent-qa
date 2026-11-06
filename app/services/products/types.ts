export type ProductFact = {
  handle: string;
  title: string;
  descriptionHtml: string;
  vendor: string;
  productType: string;
  variants: {
    sku: string;
    barcode: string;
    price: string;
    options: Record<string, string>;
  }[];
  metafields: Record<string, string>;
};
export type ProductAnswer = {
  status: "matched" | "insufficient_evidence" | "no_matches";
  matches: {
    handle: string;
    variantOptions: Record<string, string>;
    evidence: { field: string; value: string }[];
  }[];
  explanation: string;
};
export type ProductProbe = {
  answer: ProductAnswer;
  raw: unknown;
  elapsedMs: number;
};
export type ProductSummary = {
  scope: "product_demo";
  total: number;
  passed: number;
  failed: number;
  needsReview: number;
  errors: number;
  stable: boolean;
  fixtureCompatible: boolean;
  productCount: number;
  independentReview: "pending";
};
