/**
 * engine/parsers/index.ts
 *
 * Public surface of the engine parsers layer.
 */

export {
  // Types & Interfaces
  type PublicPolicyType,
  type PublicPolicy,
  type PublicCatalogStatus,
  type PublicCatalogResult,
  type PublicPoliciesResult,
  type PublicAgentDirectives,
  type PublicStoreAuditSnapshot,
  type FetchOptions,
  type PublicCatalogOptions,
  type PublicSnapshotOptions,

  // Domain & SSRF
  normalizeStoreDomain,
  isSafePublicDomain,

  // Helpers
  cleanBarcode,
  stripHtmlToText,

  // Parsers
  parsePublicProductsJson,
  parsePublicPoliciesJson,
  parsePublicAgentDirectives,

  // Network Fetchers
  fetchPublicCatalog,
  fetchPublicPolicies,
  fetchPublicAgentDirectives,
  fetchPublicStoreAuditSnapshot,
} from "./public-storefront.js";
