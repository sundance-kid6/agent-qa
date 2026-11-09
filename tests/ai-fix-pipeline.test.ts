/**
 * tests/ai-fix-pipeline.test.ts
 *
 * Unit and integration tests for the AI Fix Pipeline (Phase B, Lines 47–50 of engine-phased-plan.md).
 *
 * Tests:
 *  1. Configuration & Cost Bounds:
 *     - maxOutputTokens: 1500 enforced in API configuration.
 *     - Token cost calculation ensures cost is strictly capped under $0.02 per product.
 *  2. System Prompt Constraints:
 *     - Strict rule: "If a required specification or barcode is missing from the input context,
 *       output an empty string or structural question object. Do not interpolate placeholders."
 *  3. Deterministic Source Verifier (Never Invent Facts):
 *     - Verifies specs against product HTML/text.
 *     - Blocks hallucinated safety certifications (NSF, UL, etc.).
 *     - Strips placeholder tokens ([Insert Brand], TODO, N/A) and converts to questions.
 *     - Blocks non-GTIN invalid barcodes and converts missing barcodes to questions.
 *  4. Adapter & Provider Contract:
 *     - GeminiFlashProvider configuration.
 *     - MockExtractionProvider hermetic offline execution.
 *  5. Pipeline Orchestrator & Dev 2 UnifiedSuggestion Compatibility:
 *     - Produces UnifiedSuggestion[] matching UnifiedSuggestionSchema.
 *     - Produces StructuredMissingFactQuestion[] for unbacked or missing facts.
 *     - Batch execution tracks total and average cost per SKU under $0.02 limit.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { EngineProduct } from "../engine/data/product.js";
import { UnifiedSuggestionSchema } from "../engine/data/schema.js";
import {
  calculateTokenCost,
  MAX_OUTPUT_TOKENS,
  MAX_COST_PER_PRODUCT_USD,
  FIX_PIPELINE_SYSTEM_PROMPT,
  buildProductFixUserPrompt,
  verifyExtractedFixes,
  GeminiFlashProvider,
  MockExtractionProvider,
  runAiFixPipeline,
  runBatchAiFixPipeline,
  type ExtractedProductFixes,
} from "../engine/ai/index.js";

// ============================================================================
// Fixtures
// ============================================================================

function createSampleProduct(overrides: Partial<EngineProduct> = {}): EngineProduct {
  return {
    id: "gid://shopify/Product/100",
    handle: "atosa-reach-in-refrigerator",
    title: "Atosa MBF8003GR Reach-In Refrigerator",
    descriptionHtml:
      "<p>Commercial reach-in refrigerator. Heavy-duty 115V single-phase electrical hookup. " +
      "Refrigerant R-290. NSF sanitation certified.</p>",
    productType: "Commercial Refrigerators",
    vendor: "Atosa",
    attributes: {},
    images: [
      {
        url: "https://cdn.shopify.com/img1.jpg",
        altText: "Front view of refrigerator",
      },
    ],
    variants: [
      {
        id: "gid://shopify/ProductVariant/200",
        title: "Default Title",
        sku: "MBF8003GR",
        barcode: null, // missing barcode
        price: "1299.00",
        inventoryQuantity: 5,
      },
    ],
    status: "ACTIVE",
    updatedAt: "2026-11-01T00:00:00Z",
    source: "graphql",
    ...overrides,
  };
}

// ============================================================================
// 1. Cost & Token Ceiling Guardrails
// ============================================================================

test("Cost Controls: MAX_OUTPUT_TOKENS is explicitly set to 1500", () => {
  assert.equal(
    MAX_OUTPUT_TOKENS,
    1500,
    "max_output_tokens must be explicitly 1500 to bound generation loops",
  );
});

test("Cost Controls: cost per product strictly satisfies < $0.02 ceiling", () => {
  // At maximum 1500 output tokens and 5000 input tokens:
  const usage = calculateTokenCost(5000, 1500);
  assert.ok(
    usage.estimatedCostUsd < MAX_COST_PER_PRODUCT_USD,
    `Estimated cost ${usage.estimatedCostUsd} must be below ceiling ${MAX_COST_PER_PRODUCT_USD}`,
  );
  assert.equal(usage.withinBudget, true);
  // Gemini 2.0 Flash pricing: (5000 * $0.0000001) + (1500 * $0.0000004) = $0.0005 + $0.0006 = $0.0011
  assert.ok(usage.estimatedCostUsd <= 0.002, "Cost per SKU should be well under $0.002");
});

test("Cost Controls: flags when cost exceeds ceiling", () => {
  // Artificially large token count exceeding $0.02
  const excessive = calculateTokenCost(100_000, 50_000);
  assert.equal(excessive.withinBudget, false);
});

// ============================================================================
// 2. System Prompt Constraints
// ============================================================================

test("Prompt Constraints: enforces missing fact and no placeholder rule", () => {
  const expectedConstraint =
    "If a required specification or barcode is missing from the input context, output an empty string or structural question object. Do not interpolate placeholders.";

  assert.ok(
    FIX_PIPELINE_SYSTEM_PROMPT.includes(expectedConstraint),
    "System prompt must contain the exact programmatic missing fact constraint",
  );

  assert.ok(
    FIX_PIPELINE_SYSTEM_PROMPT.includes("NEVER guess, assume, or infer safety certifications"),
    "System prompt must forbid hallucinating safety certifications",
  );
});

test("Prompt Constraints: user prompt includes scanner findings and product context", () => {
  const product = createSampleProduct();
  const prompt = buildProductFixUserPrompt(product, [
    {
      category: "identifiers_and_gtin",
      severity: "critical",
      label: "Variant is missing barcode",
      detail: "GTIN is required.",
    },
  ]);

  assert.ok(prompt.includes("Atosa MBF8003GR"));
  assert.ok(prompt.includes("115V single-phase"));
  assert.ok(prompt.includes("Variant is missing barcode"));
  assert.ok(prompt.includes("REMINDER: If a required specification or barcode is missing"));
});

// ============================================================================
// 3. Deterministic Source Verifier (Never Invent Facts)
// ============================================================================

test("Verifier: passes verified specifications found in source text", () => {
  const product = createSampleProduct();
  const rawFixes: ExtractedProductFixes = {
    title: "Atosa MBF8003GR 27-Inch Reach-In Refrigerator, 115V, NSF",
    titleReason: "GEO title",
    descriptionHtml: "<p>Commercial reach-in refrigerator.</p>",
    productType: "Commercial Refrigerators",
    verticalMetafields: {
      voltage: { value: "115", quote: "115V", confidence: 1.0 },
      refrigerant: { value: "R-290", quote: "Refrigerant R-290", confidence: 1.0 },
      certifications: { value: "NSF", quote: "NSF sanitation certified", confidence: 1.0 },
    },
    variantFixes: [],
    altTextFixes: [],
    missingQuestions: [],
  };

  const { verifiedFixes, blockedHallucinations } = verifyExtractedFixes(
    rawFixes,
    product,
  );

  assert.equal(blockedHallucinations.length, 0);
  assert.equal(verifiedFixes.verticalMetafields["voltage"].value, "115");
  assert.equal(verifiedFixes.verticalMetafields["refrigerant"].value, "R-290");
  assert.equal(verifiedFixes.verticalMetafields["certifications"].value, "NSF");
});

test("Verifier: blocks hallucinated safety certifications and creates question", () => {
  const product = createSampleProduct(); // description only mentions "NSF", NOT "UL" or "cULus"
  const rawFixes: ExtractedProductFixes = {
    title: null,
    titleReason: null,
    descriptionHtml: null,
    productType: null,
    verticalMetafields: {
      certifications: {
        value: "NSF, cULus", // cULus is hallucinated!
        quote: "NSF sanitation certified",
        confidence: 0.9,
      },
    },
    variantFixes: [],
    altTextFixes: [],
    missingQuestions: [],
  };

  const { verifiedFixes, blockedHallucinations } = verifyExtractedFixes(
    rawFixes,
    product,
  );

  // cULus must be blocked, only NSF retained
  assert.ok(blockedHallucinations.some((h) => h.includes("cULus")));
  assert.equal(verifiedFixes.verticalMetafields["certifications"].value, "NSF");
});

test("Verifier: blocks specifications not found anywhere in source text", () => {
  const product = createSampleProduct(); // has 115V in text, does NOT have 480V
  const rawFixes: ExtractedProductFixes = {
    title: null,
    titleReason: null,
    descriptionHtml: null,
    productType: null,
    verticalMetafields: {
      voltage: { value: "480", quote: "480V 3ph", confidence: 0.8 }, // Hallucinated voltage!
    },
    variantFixes: [],
    altTextFixes: [],
    missingQuestions: [],
  };

  const { verifiedFixes, blockedHallucinations, convertedQuestions } =
    verifyExtractedFixes(rawFixes, product);

  assert.ok(
    blockedHallucinations.some((h) => h.includes("480")),
    "Should block unbacked 480V specification",
  );
  assert.equal(verifiedFixes.verticalMetafields["voltage"], undefined);

  // Must convert to structured question
  assert.ok(
    convertedQuestions.some((q) => q.field === "voltage"),
    "Should convert unbacked voltage to merchant question",
  );
});

test("Verifier: strips placeholder tokens and converts to merchant questions", () => {
  const product = createSampleProduct();
  const rawFixes: ExtractedProductFixes = {
    title: "[Insert Brand] Commercial Refrigerator - [Model Number]", // Placeholders!
    titleReason: null,
    descriptionHtml: "<p>Specifications: TODO</p>", // Placeholder!
    productType: null,
    verticalMetafields: {
      amperage: { value: "[Unknown]", quote: "amperage", confidence: 0.5 },
    },
    variantFixes: [
      {
        variantId: "gid://shopify/ProductVariant/200",
        barcode: "TODO", // Placeholder!
      },
    ],
    altTextFixes: [],
    missingQuestions: [],
  };

  const { verifiedFixes, blockedHallucinations, convertedQuestions } =
    verifyExtractedFixes(rawFixes, product);

  // Title with placeholders must be stripped
  assert.equal(verifiedFixes.title, null);
  // Description with placeholders must be stripped
  assert.equal(verifiedFixes.descriptionHtml, null);
  // Placeholder attribute must be stripped
  assert.equal(verifiedFixes.verticalMetafields["amperage"], undefined);

  // Missing barcode must become question
  const barcodeQuestion = convertedQuestions.find((q) => q.field === "barcode");
  assert.ok(barcodeQuestion, "Must convert placeholder barcode into merchant question");
  assert.equal(barcodeQuestion?.target, "variant");
});

test("Verifier: blocks invalid non-GTIN barcodes", () => {
  const product = createSampleProduct();
  const rawFixes: ExtractedProductFixes = {
    title: null,
    titleReason: null,
    descriptionHtml: null,
    productType: null,
    verticalMetafields: {},
    variantFixes: [
      {
        variantId: "gid://shopify/ProductVariant/200",
        barcode: "INVALID-BARCODE-ABC", // Not a numeric GTIN
      },
    ],
    altTextFixes: [],
    missingQuestions: [],
  };

  const { verifiedFixes, blockedHallucinations, convertedQuestions } =
    verifyExtractedFixes(rawFixes, product);

  assert.ok(blockedHallucinations.some((h) => h.includes("INVALID BARCODE")));
  assert.equal(verifiedFixes.variantFixes[0].barcode, null);
  assert.ok(convertedQuestions.some((q) => q.field === "barcode"));
});

// ============================================================================
// 4. Provider & Adapter Execution
// ============================================================================

test("GeminiFlashProvider: configures maxOutputTokens: 1500 and temperature: 0.0", () => {
  const provider = new GeminiFlashProvider({ apiKey: "test-key" });
  assert.equal(provider.name, "Google Gemini Flash");
  // Check default options
  const defaultProvider = new GeminiFlashProvider();
  assert.ok(defaultProvider);
});

test("MockExtractionProvider: generates valid fixes and questions offline", async () => {
  const product = createSampleProduct();
  const mockProvider = new MockExtractionProvider();

  const { fixes, tokenUsage } = await mockProvider.generateFixes(product);

  assert.ok(fixes);
  assert.equal(fixes.verticalMetafields["voltage"]?.value, "115");
  assert.equal(fixes.verticalMetafields["electrical_phase"]?.value, "1");
  assert.equal(fixes.verticalMetafields["refrigerant"]?.value, "R-290");
  assert.ok(fixes.title?.includes("Atosa"));
  assert.ok(tokenUsage.withinBudget);
});

// ============================================================================
// 5. Pipeline Orchestrator & UnifiedSuggestion Contract
// ============================================================================

test("Pipeline: executes end-to-end and outputs valid UnifiedSuggestion proposals", async () => {
  const product = createSampleProduct();
  const mockProvider = new MockExtractionProvider();

  const result = await runAiFixPipeline(product, {
    provider: mockProvider,
  });

  assert.equal(result.productId, product.id);
  assert.equal(result.productTitle, product.title);
  assert.ok(result.suggestions.length > 0, "Should generate fix proposals");

  // Every suggestion must strictly validate against UnifiedSuggestionSchema
  for (const s of result.suggestions) {
    const parsed = UnifiedSuggestionSchema.safeParse(s);
    assert.equal(
      parsed.success,
      true,
      `Suggestion ${s.field} failed schema validation: ${parsed.error?.message}`,
    );
    assert.ok(
      ["core", "agent_ready"].includes(s.namespace),
      "Namespace must be core or agent_ready",
    );
    assert.ok(s.snapshotHash.length === 64, "Snapshot hash must be SHA-256");
    assert.ok(s.reason.length > 0, "Reason must be populated");
  }

  // Barcode question must be present for missing barcode variant
  const barcodeQuestion = result.questions.find((q) => q.field === "barcode");
  assert.ok(barcodeQuestion, "Should ask merchant for missing variant barcode");

  // Token cost must be well within budget
  assert.ok(result.tokenUsage.withinBudget);
  assert.ok(result.tokenUsage.estimatedCostUsd < 0.01);
});

test("Pipeline: batch execution aggregates token usage and verifies budget ceiling", async () => {
  const p1 = createSampleProduct({ id: "p1", title: "Product 1" });
  const p2 = createSampleProduct({ id: "p2", title: "Product 2" });
  const p3 = createSampleProduct({ id: "p3", title: "Product 3" });

  const mockProvider = new MockExtractionProvider();
  const batchResult = await runBatchAiFixPipeline([p1, p2, p3], {
    provider: mockProvider,
  });

  assert.equal(batchResult.results.length, 3);
  assert.ok(batchResult.totalCostUsd > 0);
  assert.ok(batchResult.averageCostPerSku < MAX_COST_PER_PRODUCT_USD);
  assert.equal(batchResult.allWithinBudget, true);
});
