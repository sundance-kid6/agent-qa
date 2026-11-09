/**
 * engine/ai/index.ts
 *
 * Public surface of the Engine AI Fix Pipeline layer (Phase B, Lines 47–50).
 */

export {
  // Types & Schemas
  type StructuredMissingFactQuestion,
  type ExtractedMetafieldFix,
  type ExtractedVariantFix,
  type ExtractedAltTextFix,
  type ExtractedProductFixes,
  type TokenUsage,
  type AiFixPipelineResult,
  StructuredMissingFactQuestionSchema,
  ExtractedMetafieldFixSchema,
  ExtractedVariantFixSchema,
  ExtractedAltTextFixSchema,
  ExtractedProductFixesSchema,
  MAX_COST_PER_PRODUCT_USD,
  MAX_OUTPUT_TOKENS,
  calculateTokenCost,
} from "./types.js";

export {
  // Prompts
  FIX_PIPELINE_SYSTEM_PROMPT,
  buildProductFixUserPrompt,
} from "./prompts.js";

export {
  // Verifier
  type VerificationResult,
  normalizeForSearch,
  appearsInCorpus,
  verifyExtractedFixes,
} from "./verifier.js";

export {
  // Providers
  type ExtractionProvider,
  type GeminiProviderOptions,
  GeminiFlashProvider,
  MockExtractionProvider,
} from "./adapter.js";

export {
  // Pipeline Orchestrator
  type PipelineOptions,
  computeSnapshotHash,
  runAiFixPipeline,
  runBatchAiFixPipeline,
} from "./pipeline.js";
