/**
 * engine/checks/index.ts
 *
 * Public surface of the engine checks layer.
 * Import readiness scanner types and functions from here.
 */

export {
  // Types
  type FindingSeverity,
  type FindingCategory,
  type ScannerFinding,
  type ProductScanResult,
  type AgentsMdInput,

  // Individual scanners (useful for unit testing each check in isolation)
  scanTitleClarity,
  scanDescriptionCompleteness,
  scanCategoryAndAttributes,
  scanVariantConsistency,
  scanAltTextCoverage,
  scanIdentifiersAndGtin,
  scanAgentsMd,

  // Orchestrators
  runProductScanners,
  runBatchProductScanners,
} from "./product-scanners.js";
