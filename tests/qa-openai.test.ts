import { test } from "node:test";
import assert from "node:assert/strict";
import { openAiAssessmentProvider } from "../app/services/qa/openai-assessment.server";
import {
  qaAiEnabled,
  configuredQaProvider,
  assessWithAi,
  newAiBudget,
} from "../app/services/qa/ai-grader.server";
import { referenceTruth } from "./fixtures/qa-truth";
import { assessmentSources } from "../app/services/qa/assessment";
import { assessMerchantAnswer } from "../app/services/qa/merchant-question";

const truth = referenceTruth({});
const sources = assessmentSources(truth, "returns");
const input = {
  question: "What is the return window?",
  answer: "30 days from delivery.",
  sources,
};
const grade = {
  verdict: "correct",
  reason: "The return window is supported by the policy quote.",
  expectedAnswer: "30 days from delivery.",
  suggestedFix: "No change needed.",
  confidence: 0.98,
  evidence: [{ sourceId: sources[0].id, quote: sources[0].text }],
};
const completed = (value: unknown) =>
  new Response(
    JSON.stringify({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(value) }],
        },
      ],
    }),
  );

test("OpenAI policy request uses strict output, no storage, and the same evidence validation", async () => {
  const provider = openAiAssessmentProvider(
    "fake-key",
    async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(options?.redirect, "error");
      const body = JSON.parse(String(options?.body));
      assert.equal(body.store, false);
      assert.equal(body.text.format.strict, true);
      assert.equal(body.text.format.schema.additionalProperties, false);
      assert.ok(body.text.format.schema.required.includes("evidence"));
      assert.deepEqual(JSON.parse(body.input), input);
      return completed(grade);
    },
  );
  const result = await assessWithAi(
    input.question,
    "returns",
    input.answer,
    "answered_unverified",
    truth,
    assessMerchantAnswer("returns", input.answer, "answered_unverified", truth),
    newAiBudget(),
    provider,
  );
  assert.equal(result.verdict, "correct");
  assert.equal(result.assessmentMethod, "ai_with_source_validation");
});

test("OpenAI fabricated evidence cannot become a pass", async () => {
  const budget = newAiBudget();
  const provider = openAiAssessmentProvider("fake-key", async () =>
    completed({
      ...grade,
      evidence: [
        { sourceId: sources[0].id, quote: "A fabricated 90 day policy." },
      ],
    }),
  );
  const result = await assessWithAi(
    input.question,
    "returns",
    input.answer,
    "answered_unverified",
    truth,
    assessMerchantAnswer("returns", input.answer, "answered_unverified", truth),
    budget,
    provider,
  );
  assert.equal(result.verdict, "needs_review");
  assert.equal(budget.stopped, true);
});

test("OpenAI failures, refusal, incomplete and malformed output fail closed without exposing bodies", async () => {
  for (const response of [
    new Response("secret provider diagnostic", { status: 401 }),
    new Response(JSON.stringify({ status: "incomplete", output: [] })),
    new Response(
      JSON.stringify({
        status: "completed",
        output: [{ type: "message", content: [{ type: "refusal" }] }],
      }),
    ),
    completed({ verdict: "correct" }),
  ]) {
    await assert.rejects(
      openAiAssessmentProvider("fake-key", async () => response)(input),
      (error: Error) => !error.message.includes("secret provider diagnostic"),
    );
  }
});

test("policy provider configuration never falls back to a different paid provider", () => {
  const keys = [
    "QA_AI_ENABLED",
    "QA_AI_SHOP",
    "QA_AI_PROVIDER",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
  ];
  const original = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    process.env.QA_AI_ENABLED = "1";
    process.env.QA_AI_SHOP = "fixture.myshopify.com";
    process.env.QA_AI_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = " ";
    process.env.GEMINI_API_KEY = "fake-gemini";
    assert.equal(qaAiEnabled("fixture.myshopify.com"), false);
    assert.equal(configuredQaProvider("fixture.myshopify.com"), undefined);
    process.env.OPENAI_API_KEY = "fake-openai";
    assert.equal(qaAiEnabled("fixture.myshopify.com"), true);
    assert.equal(
      typeof configuredQaProvider("fixture.myshopify.com"),
      "function",
    );
    assert.equal(qaAiEnabled("another.myshopify.com"), false);
    process.env.QA_AI_PROVIDER = "unknown";
    assert.equal(qaAiEnabled("fixture.myshopify.com"), false);
    delete process.env.QA_AI_PROVIDER;
    assert.equal(qaAiEnabled("fixture.myshopify.com"), true);
    process.env.QA_AI_ENABLED = "0";
    assert.equal(qaAiEnabled("fixture.myshopify.com"), false);
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});
