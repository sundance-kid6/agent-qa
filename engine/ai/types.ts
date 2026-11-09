/**
 * engine/ai/types.ts
 *
 * Type definitions and Zod schemas for the AI Fix Pipeline (Phase B, Lines 47–50).
 *
 * Rules:
 *  - Enforce strict typing on AI extraction output.
 *  - Programmatic constraint: If a specification or barcode is missing from input,
 *    output empty string or a structured question object. Never interpolate placeholders.
 *  - Max output tokens bounded at 1500 to protect cost ceiling (<$0.02/product).
 */

import { z } from "zod";
import type { UnifiedSuggestion } from "../data/schema.js";

// ============================================================================
// 1. Missing Fact Question (Structural Merchant Inquiry)
// ============================================================================

export const StructuredMissingFactQuestionSchema = z.object({
  /** Target attribute or field key, e.g. "barcode", "voltage", "return_window" */
  field: z.string(),
  /** Whether the question applies to the whole product or a specific variant */
  target: z.enum(["product", "variant"]),
  /** Variant GID or title if variant-specific */
  variantId: z.string().nullable().default(null),
  /** Variant title for merchant readability */
  variantTitle: z.string().nullable().default(null),
  /** User-friendly question prompt presented in Polaris UI */
  question: z.string(),
  /** Recommended dropdown choices if applicable (e.g. ["115V", "208V", "240V"]) */
  suggestedOptions: z.array(z.string()).default([]),
  /** Contextual explanation of why AI agents require this fact */
  helpText: z.string(),
});

export type StructuredMissingFactQuestion = z.infer<
  typeof StructuredMissingFactQuestionSchema
>;

// ============================================================================
// 2. Extracted Product Fix Output (LLM JSON Schema)
// ============================================================================

export const ExtractedMetafieldFixSchema = z.object({
  /** Extracted value as string */
  value: z.string(),
  /** Verbatim excerpt from source text/HTML verifying this value */
  quote: z.string(),
  /** Model-reported confidence score (0.0 to 1.0) */
  confidence: z.number().min(0).max(1).default(1.0),
});

export type ExtractedMetafieldFix = z.infer<typeof ExtractedMetafieldFixSchema>;

export const ExtractedVariantFixSchema = z.object({
  variantId: z.string(),
  variantTitle: z.string().nullable().default(null),
  barcode: z.string().nullable().default(null),
  sku: z.string().nullable().default(null),
  quote: z.string().nullable().default(null),
});

export type ExtractedVariantFix = z.infer<typeof ExtractedVariantFixSchema>;

export const ExtractedAltTextFixSchema = z.object({
  imageIndex: z.number().int().min(0),
  url: z.string(),
  altText: z.string(),
});

export type ExtractedAltTextFix = z.infer<typeof ExtractedAltTextFixSchema>;

export const ExtractedProductFixesSchema = z.object({
  /** Standardized GEO title conforming to [Brand] [Model] [Type] [Core Spec] [Cert] */
  title: z.string().nullable().default(null),
  /** Rationale for title rewrite */
  titleReason: z.string().nullable().default(null),
  /** Enhanced HTML description with structured spec table */
  descriptionHtml: z.string().nullable().default(null),
  /** Standard product taxonomy category */
  productType: z.string().nullable().default(null),
  /** Vertical metafield fixes keyed by attribute name */
  verticalMetafields: z.record(z.string(), ExtractedMetafieldFixSchema).default({}),
  /** Variant-level fixes (barcodes, SKUs) */
  variantFixes: z.array(ExtractedVariantFixSchema).default([]),
  /** Image alt text fixes */
  altTextFixes: z.array(ExtractedAltTextFixSchema).default([]),
  /** Missing facts converted to structural merchant questions */
  missingQuestions: z.array(StructuredMissingFactQuestionSchema).default([]),
});

export type ExtractedProductFixes = z.infer<typeof ExtractedProductFixesSchema>;

// ============================================================================
// 3. Token & Cost Tracking (<$0.02 / product fixed limit)
// ============================================================================

/** Hard ceiling cost in USD per product scan/fix operation */
export const MAX_COST_PER_PRODUCT_USD = 0.02;

/** Maximum allowable output tokens configured for API calls */
export const MAX_OUTPUT_TOKENS = 1500;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  withinBudget: boolean;
}

export function calculateTokenCost(
  inputTokens: number,
  outputTokens: number,
  inputRatePerMillion = 0.1, // $0.10 per 1M input tokens (Gemini 2.0 Flash)
  outputRatePerMillion = 0.4, // $0.40 per 1M output tokens (Gemini 2.0 Flash)
): TokenUsage {
  const inputCost = (inputTokens / 1_000_000) * inputRatePerMillion;
  const outputCost = (outputTokens / 1_000_000) * outputRatePerMillion;
  const estimatedCostUsd = Number((inputCost + outputCost).toFixed(6));

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd,
    withinBudget: estimatedCostUsd <= MAX_COST_PER_PRODUCT_USD,
  };
}

// ============================================================================
// 4. Pipeline Execution Result
// ============================================================================

export interface AiFixPipelineResult {
  productId: string;
  productTitle: string;
  /** Ready-to-approve UnifiedSuggestion proposals for Dev 2 draft queue */
  suggestions: UnifiedSuggestion[];
  /** Structured questions for missing facts that require merchant input */
  questions: StructuredMissingFactQuestion[];
  /** Blocked hallucination notices logged by verifier */
  blockedHallucinations: string[];
  /** Token and cost metrics */
  tokenUsage: TokenUsage;
}
