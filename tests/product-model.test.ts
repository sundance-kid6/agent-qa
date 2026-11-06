import test from "node:test";
import assert from "node:assert/strict";
import {
  askProductModel,
  productDemoGate,
} from "../app/services/products/model.server";
import { evaluateProductAnswer } from "../app/services/products/evaluate";
process.env.QA_PRODUCT_DEMO_ENABLED = "1";
process.env.QA_PRODUCT_DEMO_SHOP = "demo.myshopify.com";
test("only configured store can use the product demonstration", () => {
  assert.equal(productDemoGate("demo.myshopify.com").enabled, true);
  assert.equal(productDemoGate("other.myshopify.com").enabled, false);
});
test("local model request contains no expected answers and never uses a user-controlled host", async () => {
  let sent = "";
  const reply = {
    status: "insufficient_evidence",
    matches: [],
    explanation: "Unknown.",
  };
  const r = await askProductModel("Warranty?", [], async (url, options) => {
    assert.equal(url, "http://127.0.0.1:11434/api/generate");
    sent = String(options?.body);
    return new Response(
      JSON.stringify({ done: true, response: JSON.stringify(reply) }),
    );
  });
  assert.equal(r.answer.status, "insufficient_evidence");
  assert.ok(!sent.includes("expectedProductHandles"));
});
test("rejects truncated local answers", async () => {
  await assert.rejects(() =>
    askProductModel(
      "Question",
      [],
      async () =>
        new Response(
          JSON.stringify({ done: true, done_reason: "length", response: "{}" }),
        ),
    ),
  );
});
test("unavailable local model is not a successful test", async () => {
  await assert.rejects(() =>
    askProductModel(
      "Question",
      [],
      async () => new Response("", { status: 503 }),
    ),
  );
});
test("source comparison flags unsupported returned products", () => {
  assert.equal(
    evaluateProductAnswer(
      { id: "q", question: "q", expectedProductHandles: [] },
      {
        status: "matched",
        matches: [{ handle: "missing", variantOptions: {}, evidence: [] }],
        explanation: "Claim",
      },
      [],
    ).verdict,
    "wrong",
  );
});
