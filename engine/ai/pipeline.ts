/**
 * engine/ai/pipeline.ts
 *
 * The AI Fix Pipeline Orchestrator (Phase B, Lines 47–50 of engine-phased-plan.md).
 *
 * Responsibilities:
 *  1. Execute product readiness scanners to identify gaps.
 *  2. Call the ExtractionProvider (Gemini 2.0 Flash or Mock) with max_output_tokens: 1500 protection.
 *  3. Pass generated fixes through the Deterministic Source Verifier (Never Invent Facts).
 *  4. Enforce cost controls: track token usage and ensure cost is under $0.02 per product.
 *  5. Transform verified fixes into ready-to-approve UnifiedSuggestion[] proposals.
 *  6. Collect structured missing fact questions for merchant input.
 */

import { createHash } from "node:crypto";
import type { EngineProduct } from "../data/product.js";
import {
  type UnifiedSuggestion,
  formatCoreSuggestion,
  formatMetafieldSuggestion,
} from "../data/schema.js";
import {
  runProductScanners,
  type ScannerFinding,
} from "../checks/product-scanners.js";
import type { ExtractionProvider } from "./adapter.js";
import { verifyExtractedFixes } from "./verifier.js";
import {
  type AiFixPipelineResult,
  type TokenUsage,
  calculateTokenCost,
  MAX_COST_PER_PRODUCT_USD,
} from "./types.js";

export interface PipelineOptions {
  provider: ExtractionProvider;
  precomputedFindings?: ScannerFinding[];
  snapshotHash?: string;
}

/**
 * Generates a SHA-256 snapshot hash from canonical EngineProduct facts.
 */
export function computeSnapshotHash(product: EngineProduct): string {
  const content = JSON.stringify({
    id: product.id,
    handle: product.handle,
    title: product.title,
    descriptionHtml: product.descriptionHtml,
    productType: product.productType,
    vendor: product.vendor,
    attributes: product.attributes,
    variants: product.variants.map((v) => ({
      id: v.id,
      title: v.title,
      sku: v.sku,
      barcode: v.barcode,
      price: v.price,
    })),
  });
  return createHash("sha256").update(content).digest("hex");
}

/**
 * Runs the AI Fix Pipeline for a single product.
 */
export async function runAiFixPipeline(
  product: EngineProduct,
  options: PipelineOptions,
): Promise<AiFixPipelineResult> {
  const { provider, precomputedFindings } = options;
  const hash = options.snapshotHash ?? computeSnapshotHash(product);

  // 1. Identify product gaps via Readiness Scanners
  const findings = precomputedFindings ?? runProductScanners(product).findings;

  // 2. Call LLM Extraction Provider (bounded by maxOutputTokens: 1500)
  const { fixes: rawFixes, tokenUsage } = await provider.generateFixes(
    product,
    findings,
  );

  // 3. Enforce Deterministic Source Verification (Zero-Hallucination Gate)
  const { verifiedFixes, blockedHallucinations, convertedQuestions } =
    verifyExtractedFixes(rawFixes, product);

  // 4. Assemble UnifiedSuggestion[] proposals for Dev 2 draft review queue
  const suggestions: UnifiedSuggestion[] = [];

  // 4a. Title Suggestion
  if (verifiedFixes.title && verifiedFixes.title !== product.title) {
    suggestions.push(
      formatCoreSuggestion({
        productId: product.id,
        productTitle: product.title,
        field: "title",
        expectedBefore: product.title,
        proposedValue: verifiedFixes.title,
        quote: verifiedFixes.title,
        snapshotHash: hash,
        reason:
          verifiedFixes.titleReason ??
          "Standardized GEO title including brand, model, and key specifications.",
        impact: "high",
        confidence: 0.95,
      }),
    );
  }

  // 4b. Description HTML Suggestion
  if (
    verifiedFixes.descriptionHtml &&
    verifiedFixes.descriptionHtml !== product.descriptionHtml
  ) {
    suggestions.push(
      formatCoreSuggestion({
        productId: product.id,
        productTitle: product.title,
        field: "descriptionHtml",
        expectedBefore: product.descriptionHtml,
        proposedValue: verifiedFixes.descriptionHtml,
        quote: "Structured specification table formatted from verified source facts.",
        snapshotHash: hash,
        reason:
          "Enriched HTML description with clean, accessible specification table.",
        impact: "medium",
        confidence: 0.95,
      }),
    );
  }

  // 4c. Product Type / Taxonomy Suggestion
  if (
    verifiedFixes.productType &&
    verifiedFixes.productType !== product.productType
  ) {
    suggestions.push(
      formatCoreSuggestion({
        productId: product.id,
        productTitle: product.title,
        field: "productType",
        expectedBefore: product.productType,
        proposedValue: verifiedFixes.productType,
        quote: verifiedFixes.productType,
        snapshotHash: hash,
        reason: "Standardized product category for Global Catalog indexing.",
        impact: "high",
        confidence: 0.95,
      }),
    );
  }

  // 4d. Vertical Metafield Suggestions
  for (const [attrKey, spec] of Object.entries(verifiedFixes.verticalMetafields)) {
    const previousVal = product.attributes[attrKey] ?? null;
    if (spec.value !== previousVal) {
      suggestions.push(
        formatMetafieldSuggestion({
          productId: product.id,
          productTitle: product.title,
          attributeKey: attrKey,
          expectedBefore: previousVal,
          proposedValue: spec.value,
          evidenceSource: "description",
          quote: spec.quote,
          snapshotHash: hash,
          reason: `Extracted ${attrKey.replace(/_/g, " ")} specification from product text.`,
          confidence: spec.confidence,
        }),
      );
    }
  }

  // 4e. Variant Barcode / GTIN Suggestions
  for (const vf of verifiedFixes.variantFixes) {
    if (vf.barcode) {
      const existingVariant = product.variants.find((v) => v.id === vf.variantId);
      const previousBarcode = existingVariant?.barcode ?? null;

      if (vf.barcode !== previousBarcode) {
        suggestions.push(
          formatCoreSuggestion({
            productId: product.id,
            productTitle: product.title,
            variantId: vf.variantId,
            variantTitle: vf.variantTitle ?? existingVariant?.title ?? null,
            field: "barcode",
            expectedBefore: previousBarcode,
            proposedValue: vf.barcode,
            quote: vf.quote ?? vf.barcode,
            snapshotHash: hash,
            reason:
              "Verified GTIN/barcode recovered from product source specifications.",
            impact: "high",
            confidence: 1.0,
          }),
        );
      }
    }
  }

  return {
    productId: product.id,
    productTitle: product.title,
    suggestions,
    questions: convertedQuestions,
    blockedHallucinations,
    tokenUsage,
  };
}

/**
 * Runs the AI Fix Pipeline across a batch of products and aggregates results and costs.
 */
export async function runBatchAiFixPipeline(
  products: EngineProduct[],
  options: PipelineOptions,
): Promise<{
  results: AiFixPipelineResult[];
  totalCostUsd: number;
  averageCostPerSku: number;
  allWithinBudget: boolean;
}> {
  const results: AiFixPipelineResult[] = [];
  let totalCostUsd = 0;

  for (const product of products) {
    const res = await runAiFixPipeline(product, options);
    results.push(res);
    totalCostUsd += res.tokenUsage.estimatedCostUsd;
  }

  const averageCostPerSku =
    products.length > 0
      ? Number((totalCostUsd / products.length).toFixed(6))
      : 0;

  return {
    results,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    averageCostPerSku,
    allWithinBudget: averageCostPerSku <= MAX_COST_PER_PRODUCT_USD,
  };
}
