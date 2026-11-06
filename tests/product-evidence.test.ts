import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProductAnswer } from "../app/services/products/evaluate";
import type {
  ProductAnswer,
  ProductFact,
} from "../app/services/products/types";
const product: ProductFact = {
  handle: "pump",
  title: "Test pump",
  descriptionHtml: "<p>For indoor use only.</p>",
  vendor: "Acme",
  productType: "pump",
  metafields: { "spec.length": "120cm" },
  variants: [
    { sku: "A", barcode: "", price: "90.00", options: { Size: "Small" } },
    { sku: "B", barcode: "", price: "150.00", options: { Size: "Large" } },
  ],
};
const question = {
  id: "review",
  question: "Find this pump",
  expectedProductHandles: ["pump"],
};
function grade(
  field: string,
  value: string,
  variantOptions: Record<string, string> = {},
) {
  const answer: ProductAnswer = {
    status: "matched",
    matches: [{ handle: "pump", variantOptions, evidence: [{ field, value }] }],
    explanation: "Source match",
  };
  return evaluateProductAnswer(question, answer, [product]).verdict;
}
test("rejects a real value attached to a fabricated source field", () =>
  assert.equal(grade("warranty", "120cm"), "needs_review"));
test("rejects a value borrowed from another real source field", () =>
  assert.equal(grade("variants.0.price", "150.00"), "needs_review"));
test("rejects partial identifier matches", () =>
  assert.equal(grade("variants.0.sku", "A-plus"), "needs_review"));
test("accepts exact nested variant and flat metafield paths", () => {
  assert.equal(grade("variants[0].price", "90.00"), "correct");
  assert.equal(grade("product.metafields.spec.length", "120cm"), "correct");
});
test("whole source structures are compared structurally", () => {
  assert.equal(grade("variants", JSON.stringify(product.variants)), "correct");
  assert.equal(grade("variants", '[{"price":"90.00"}]'), "needs_review");
});
test("unqualified variant fields require one resolved source variant", () => {
  assert.equal(grade("sku", "A"), "needs_review");
  assert.equal(grade("sku", "A", { Size: "Small" }), "correct");
});
test("evidence cannot cite a different variant than the selected option", () =>
  assert.equal(
    grade("variants.1.price", "150.00", { Size: "Small" }),
    "needs_review",
  ));
test("invented variant selections are wrong even when question has no option label", () =>
  assert.equal(grade("title", "Test pump", { Size: "Imaginary" }), "wrong"));
test("description excerpts may quote supplied text", () =>
  assert.equal(grade("descriptionHtml", "For indoor use only."), "correct"));
