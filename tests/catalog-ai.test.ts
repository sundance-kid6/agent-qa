import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MockExtractionProvider,
  GeminiFlashProvider,
  GEMINI_31_FLASH_LITE,
  type ExtractionProvider,
} from "../engine/ai/adapter";
import { catalogAiEnabled, verifyAiDrafts } from "../app/services/catalog-review/ai-drafts.server";
import type { SourceProduct } from "../app/services/catalog-review/engine";
import { OpenAiExtractionProvider, OPENAI_EXTRACTION_MODEL } from "../engine/ai/openai";

const product: SourceProduct = {
  id: "gid://shopify/Product/1",
  title: "Reach-in cooler",
  description: "Electrical: 115 V, 1 phase.",
  updatedAt: "2026-11-17",
  metafields: {},
  variants: [{
    id: "gid://shopify/ProductVariant/2",
    title: "Default",
    selectedOptions: [],
    metafields: {},
  }],
  moreVariants: false,
};
const provider = new MockExtractionProvider({
  verticalMetafields: {
    voltage: { value: "115", quote: "Electrical: 115 V", confidence: 1 },
  },
});
const ownsRun = async () => true;

test("AI is enabled only for the configured shop with a nonempty credential", () => {
  const beforeShop = process.env.CATALOG_AI_SHOP;
  const beforeKey = process.env.GEMINI_API_KEY;
  try {
    process.env.CATALOG_AI_SHOP = "demo.myshopify.com";
    process.env.GEMINI_API_KEY = " ";
    assert.equal(catalogAiEnabled("demo.myshopify.com"), false);
    process.env.GEMINI_API_KEY = "test-key";
    assert.equal(catalogAiEnabled("other.myshopify.com"), false);
    assert.equal(catalogAiEnabled("demo.myshopify.com"), true);
  } finally {
    if (beforeShop === undefined) delete process.env.CATALOG_AI_SHOP;
    else process.env.CATALOG_AI_SHOP = beforeShop;
    if (beforeKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = beforeKey;
  }
});

test("AI request failure stops the batch and preserves supported catalog checks", async () => {
  let calls = 0;
  const failing: ExtractionProvider = {
    name: "Failure test",
    generateFixes: async () => { calls++; throw new Error("provider unavailable"); },
  };
  const result = await verifyAiDrafts([product, product], failing, ownsRun);
  assert.equal(calls, 1);
  assert.equal(result.failed, true);
  assert.equal(result.completed, 0);
  assert.equal(result.quotesByTarget.size, 0);
});

test("AI batch caps requests at ten and checks lease ownership before each call", async () => {
  const products = Array.from({ length: 12 }, (_, i) => ({
    ...product, id: `gid://shopify/Product/${i + 1}`,
  }));
  const result = await verifyAiDrafts(products, provider, ownsRun);
  assert.equal(result.attempted, 10);
  assert.equal(result.completed, 10);
  const stopped = await verifyAiDrafts(products, provider, async () => false);
  assert.equal(stopped.attempted, 0);
});

test("AI omits missing, long, ambiguous and multi-variant sources", async () => {
  const result = await verifyAiDrafts([
    { ...product, description: "" },
    { ...product, description: "x".repeat(12_001) },
    { ...product, moreVariants: true },
    { ...product, variants: [...product.variants, ...product.variants] },
    { ...product, description: "Not compatible with 115 V." },
    { ...product, description: "115/208 V." },
  ], provider, ownsRun);
  assert.equal(result.attempted, 0);
});

test("an unrelated source quote cannot substantiate a technical value", async () => {
  const wrongQuote = new MockExtractionProvider({
    verticalMetafields: {
      voltage: { value: "115", quote: "1 phase", confidence: 1 },
    },
  });
  const result = await verifyAiDrafts([product], wrongQuote, ownsRun);
  assert.equal(result.completed, 1);
  assert.equal(result.quotesByTarget.size, 0);
});

test("cost target violation stops AI requests and saves no model endorsement", async () => {
  const expensive: ExtractionProvider = {
    name: "Cost target test",
    generateFixes: async (p, findings) => {
      const result = await provider.generateFixes(p, findings);
      return {
        ...result,
        tokenUsage: { ...result.tokenUsage, estimatedCostUsd: 0.03, withinBudget: false },
      };
    },
  };
  const result = await verifyAiDrafts([product, product], expensive, ownsRun);
  assert.equal(result.attempted, 1);
  assert.equal(result.overBudget, true);
  assert.equal(result.quotesByTarget.size, 0);
});

test("Gemini request uses a bounded extraction prompt and prices both output and thinking tokens", async () => {
  const gemini = new GeminiFlashProvider({
    apiKey: "test-key",
    modelName: GEMINI_31_FLASH_LITE,
    evidenceFields: ["voltage"],
  });
  let called = false;
  const client = {
    models: {
      generateContent: async (request: {
        model: string;
        contents: string[];
        config: { maxOutputTokens: number; httpOptions: { retryOptions: { attempts: number } }; abortSignal: AbortSignal };
      }) => {
        called = true;
        assert.equal(request.model, GEMINI_31_FLASH_LITE);
        assert.equal(request.config.maxOutputTokens, 1500);
        assert.equal(request.config.httpOptions.retryOptions.attempts, 1);
        assert.ok(request.config.abortSignal);
        const prompt = JSON.parse(request.contents[0]);
        assert.deepEqual(Object.keys(prompt), ["description", "fields"]);
        assert.deepEqual(prompt.fields, ["voltage"]);
        return {
          text: '{"verticalMetafields":{"voltage":{"value":"115","quote":"115 V","confidence":1}}}',
          usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, thoughtsTokenCount: 50 },
        };
      },
    },
  };
  Object.assign(gemini, { aiClient: client });
  const result = await verifyAiDrafts([product], gemini, ownsRun);
  assert.equal(called, true);
  assert.equal(result.quotesByTarget.size, 1);
  assert.equal(result.estimatedCostUsd, 0.000475);
});

test("OpenAI extraction reaches the same verified review path with usage and strict output", async () => {
  const send: typeof fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, OPENAI_EXTRACTION_MODEL);
    assert.equal(body.store, false);
    assert.equal(body.max_output_tokens, 800);
    assert.equal(body.reasoning.effort, "none");
    assert.equal(body.text.format.strict, true);
    assert.deepEqual(Object.keys(JSON.parse(body.input)), ["description"]);
    return Response.json({
      status: "completed",
      usage: { input_tokens: 500, output_tokens: 100 },
      output: [{
        type: "message",
        content: [{
          type: "output_text",
          text: JSON.stringify({
            voltage: { value: "115", quote: "115 V", confidence: 1 },
            electrical_phase: null, btu_per_hour: null, amperage: null, wattage: null,
          }),
        }],
      }],
    });
  };
  const openai = new OpenAiExtractionProvider("test-key", send);
  const result = await verifyAiDrafts([product], openai, ownsRun);
  assert.equal(result.completed, 1);
  assert.equal(result.quotesByTarget.get(product.id + "/voltage"), "115 V");
  assert.equal(result.estimatedCostUsd, 0.0022);
});

test("OpenAI errors and incomplete responses stop extraction without importing output", async () => {
  for (const response of [
    new Response("do not log this body", { status: 401 }),
    Response.json({ status: "incomplete", output: [] }),
    Response.json({ status: "completed", output: [] }),
  ]) {
    const send: typeof fetch = async () => response;
    const result = await verifyAiDrafts([product], new OpenAiExtractionProvider("test", send), ownsRun);
    assert.equal(result.failed, true);
    assert.equal(result.quotesByTarget.size, 0);
  }
});
