import type { ProductFact, ProductAnswer } from "./types";
export function selectByNumericConstraints(
  question: string,
  products: ProductFact[],
): null | {
  requiresReview: boolean;
  parsed: unknown;
  unknownProductCount?: number;
  answer: ProductAnswer;
};
