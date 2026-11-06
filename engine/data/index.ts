/**
 * engine/data/index.ts
 *
 * Public surface of the engine data layer. Import from here, not from
 * individual adapter files, so internal paths can change without touching
 * call sites.
 */

export {
  EngineProductSchema,
  EngineVariantSchema,
  EngineImageSchema,
  type EngineProduct,
  type EngineVariant,
  type EngineImage,
} from "./product.js";

export {
  fromGraphQL,
  fromGraphQLPage,
  PRODUCT_READINESS_QUERY,
  PRODUCTS_PAGE_QUERY,
  type GqlProduct,
} from "./graphql-adapter.js";

export { fromCSV } from "./csv-adapter.js";

export {
  VERTICAL_ID,
  VERTICAL_NAME,
  FOODSERVICE_ATTRIBUTES,
  VerticalAttributeSchema,
  type VerticalAttribute,
  type VerticalAttributeCategory,
  type ShopifyMetafieldType,
  type ShopifyMetafieldDefinitionInput,
  generateMetafieldDefinitions,
  CREATE_METAFIELD_DEFINITION_MUTATION,
  UnifiedSuggestionSchema,
  type UnifiedSuggestion,
  type SuggestionNamespace,
  type SuggestionImpact,
  type SuggestionEvidence,
  type SuggestionEvidenceSource,
  buildTargetKey,
  formatCoreSuggestion,
  formatMetafieldSuggestion,
} from "./schema.js";
