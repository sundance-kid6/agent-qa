/**
 * engine/data/schema.ts
 *
 * Vertical Attribute Schema & Unified Suggestion Contract
 * Vertical: Commercial Foodservice Prep & Refrigeration Equipment
 *
 * Implements:
 *  1. Vertical attribute catalog with standardized types, units, and descriptions.
 *  2. Shopify Metafield Definition generator (for automatic setup on app install).
 *  3. Unified Suggestion / Fix Contract:
 *     - namespace: "core" for titles, descriptions, and barcodes
 *     - namespace: "agent_ready" for custom vertical metafields
 *     - impact: "high" | "medium" | "low" (powers the "Top 10 highest-impact" UI sort)
 *     - confidence: number (0.0 to 1.0, powers high-confidence bulk approval)
 *
 * Fully compatible with Rakshitha's CatalogProposal storage (PR #4).
 */

import { z } from "zod";

// ============================================================================
// 1. VERTICAL ATTRIBUTE SCHEMA
// ============================================================================

export const VERTICAL_ID = "commercial-foodservice-refrigeration" as const;
export const VERTICAL_NAME =
  "Commercial Foodservice Prep & Refrigeration Equipment" as const;

export const VerticalAttributeCategorySchema = z.enum([
  "utilities",     // Electrical, voltage, phase, amps
  "thermal",       // Heat output, gas type, BTU
  "refrigeration", // Refrigerant, temperature range, defrost
  "dimensions",    // Width, depth, height, capacity
  "compliance",    // NSF, UL, ETL certifications, stainless steel grade
]);
export type VerticalAttributeCategory = z.infer<
  typeof VerticalAttributeCategorySchema
>;

export const ShopifyMetafieldTypeSchema = z.enum([
  "single_line_text_field",
  "multi_line_text_field",
  "number_decimal",
  "number_integer",
  "boolean",
  "list.single_line_text_field",
]);
export type ShopifyMetafieldType = z.infer<typeof ShopifyMetafieldTypeSchema>;

export const VerticalAttributeSchema = z.object({
  /** Identifier key, e.g. "voltage", "refrigerant" */
  key: z.string(),
  /** Human-readable display label for Polaris UI, e.g. "Voltage (V)" */
  label: z.string(),
  /** Metafield namespace: always "agent_ready" for vertical attributes */
  namespace: z.literal("agent_ready").default("agent_ready"),
  /** Shopify GraphQL metafield type */
  type: ShopifyMetafieldTypeSchema,
  /** Detailed description for Shopify Admin definition tooltip */
  description: z.string(),
  /** Logical attribute grouping */
  category: VerticalAttributeCategorySchema,
  /** Applicable Shopify resource owner */
  ownerType: z.enum(["PRODUCT", "PRODUCTVARIANT"]).default("PRODUCT"),
  /** Physical unit of measure (if applicable) */
  unit: z.string().nullable().default(null),
  /** Whether absence of this attribute severely impairs AI shopping agent discovery */
  requiredForAiReadiness: z.boolean().default(false),
});
export type VerticalAttribute = z.infer<typeof VerticalAttributeSchema>;

/**
 * Standardized vertical attribute dictionary for
 * Commercial Foodservice Prep & Refrigeration Equipment.
 */
export const FOODSERVICE_ATTRIBUTES: Record<string, VerticalAttribute> = {
  // --- Utilities & Electrical ---
  voltage: {
    key: "voltage",
    label: "Voltage (V)",
    namespace: "agent_ready",
    type: "number_decimal",
    description:
      "Nominal operating voltage required (e.g. 115, 208, 230, 240, 480).",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: "V",
    requiredForAiReadiness: true,
  },
  electrical_phase: {
    key: "electrical_phase",
    label: "Electrical Phase",
    namespace: "agent_ready",
    type: "number_integer",
    description:
      "Electrical power phase: 1 for single-phase (1ph), 3 for three-phase (3ph).",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: "ph",
    requiredForAiReadiness: true,
  },
  amperage: {
    key: "amperage",
    label: "Amperage (A)",
    namespace: "agent_ready",
    type: "number_decimal",
    description:
      "Full load operating electrical current in Amperes (e.g. 5.4, 15.0).",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: "A",
    requiredForAiReadiness: false,
  },
  wattage: {
    key: "wattage",
    label: "Wattage (W)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Rated electrical power draw in Watts.",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: "W",
    requiredForAiReadiness: false,
  },
  nema_plug: {
    key: "nema_plug",
    label: "NEMA Plug Configuration",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description:
      "Standard NEMA electrical plug type (e.g. 5-15P, 6-20P, or Hardwired).",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },
  hertz: {
    key: "hertz",
    label: "Frequency (Hz)",
    namespace: "agent_ready",
    type: "number_integer",
    description: "AC electrical frequency in Hertz (usually 60 Hz in US/CA).",
    category: "utilities",
    ownerType: "PRODUCT",
    unit: "Hz",
    requiredForAiReadiness: false,
  },

  // --- Thermal & Gas ---
  btu_per_hour: {
    key: "btu_per_hour",
    label: "Heat Output (BTU/hr)",
    namespace: "agent_ready",
    type: "number_decimal",
    description:
      "Burner heat output rating in British Thermal Units per hour (e.g. 30000, 102000).",
    category: "thermal",
    ownerType: "PRODUCT",
    unit: "BTU/hr",
    requiredForAiReadiness: true,
  },
  gas_type: {
    key: "gas_type",
    label: "Gas Fuel Type",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description:
      "Gas supply fuel type: 'Natural Gas' (NG) or 'Liquid Propane' (LP).",
    category: "thermal",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },

  // --- Refrigeration & Cooling ---
  refrigerant: {
    key: "refrigerant",
    label: "Refrigerant Type",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description:
      "Commercial refrigerant designation (e.g. R-290, R-404A, R-134a, R-448A).",
    category: "refrigeration",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: true,
  },
  temperature_min_f: {
    key: "temperature_min_f",
    label: "Min Operating Temp (°F)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Minimum holding temperature in degrees Fahrenheit (e.g. 33, -10).",
    category: "refrigeration",
    ownerType: "PRODUCT",
    unit: "°F",
    requiredForAiReadiness: false,
  },
  temperature_max_f: {
    key: "temperature_max_f",
    label: "Max Operating Temp (°F)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Maximum holding temperature in degrees Fahrenheit (e.g. 38, 0).",
    category: "refrigeration",
    ownerType: "PRODUCT",
    unit: "°F",
    requiredForAiReadiness: false,
  },
  defrost_type: {
    key: "defrost_type",
    label: "Defrost System",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description:
      "Refrigeration defrost system (Automatic, Electric, Off-Cycle, Hot Gas).",
    category: "refrigeration",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },

  // --- Dimensions & Capacity ---
  width_in: {
    key: "width_in",
    label: "Width (in)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Exterior product width in inches.",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: "in",
    requiredForAiReadiness: true,
  },
  depth_in: {
    key: "depth_in",
    label: "Depth (in)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Exterior product depth in inches.",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: "in",
    requiredForAiReadiness: true,
  },
  height_in: {
    key: "height_in",
    label: "Height (in)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Exterior product height in inches.",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: "in",
    requiredForAiReadiness: true,
  },
  capacity_cu_ft: {
    key: "capacity_cu_ft",
    label: "Storage Capacity (cu ft)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Usable internal storage volume in cubic feet.",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: "cu ft",
    requiredForAiReadiness: false,
  },
  oil_capacity_lbs: {
    key: "oil_capacity_lbs",
    label: "Fryer Oil Capacity (lbs)",
    namespace: "agent_ready",
    type: "number_decimal",
    description: "Fryer oil tank capacity in pounds (e.g. 40, 50, 75).",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: "lbs",
    requiredForAiReadiness: false,
  },
  door_count: {
    key: "door_count",
    label: "Door Count",
    namespace: "agent_ready",
    type: "number_integer",
    description: "Number of access doors (e.g. 1, 2, 3).",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },
  door_style: {
    key: "door_style",
    label: "Door Style",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description: "Door construction style (Solid, Glass, Sliding, Half Door).",
    category: "dimensions",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },

  // --- Compliance & Construction ---
  certifications: {
    key: "certifications",
    label: "Commercial Certifications",
    namespace: "agent_ready",
    type: "list.single_line_text_field",
    description:
      "Sanitation and electrical safety certifications (e.g. NSF, cULus, ETL-Sanitation, ANSI, CSA).",
    category: "compliance",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: true,
  },
  construction_material: {
    key: "construction_material",
    label: "Construction Material",
    namespace: "agent_ready",
    type: "single_line_text_field",
    description:
      "Primary construction metal (e.g. 304 Stainless Steel, Aluminum).",
    category: "compliance",
    ownerType: "PRODUCT",
    unit: null,
    requiredForAiReadiness: false,
  },
};

// ============================================================================
// 2. SHOPIFY METAFIELD DEFINITION GENERATOR
// ============================================================================

export type ShopifyMetafieldDefinitionInput = {
  name: string;
  namespace: string;
  key: string;
  description: string;
  type: string;
  ownerType: "PRODUCT" | "PRODUCTVARIANT";
  pin: boolean;
};

/**
 * Generate Shopify `metafieldDefinitionCreate` inputs for all foodservice attributes.
 * Run during app install to ensure definitions exist in Shopify Admin.
 */
export function generateMetafieldDefinitions(
  ownerType: "PRODUCT" | "PRODUCTVARIANT" = "PRODUCT",
): ShopifyMetafieldDefinitionInput[] {
  return Object.values(FOODSERVICE_ATTRIBUTES)
    .filter((attr) => attr.ownerType === ownerType)
    .map((attr) => ({
      name: attr.label,
      namespace: attr.namespace,
      key: attr.key,
      description: attr.description,
      type: attr.type,
      ownerType: attr.ownerType,
      pin: true, // Pins the field in Shopify Admin for easy merchant inspection
    }));
}

/** GraphQL mutation string for creating a metafield definition in Shopify Admin */
export const CREATE_METAFIELD_DEFINITION_MUTATION = `#graphql
  mutation CreateMetafieldDefinition($definition: MetafieldDefinitionInput!) {
    metafieldDefinitionCreate(definition: $definition) {
      createdDefinition {
        id
        namespace
        key
        name
        type { name }
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

// ============================================================================
// 3. UNIFIED SUGGESTION / FIX CONTRACT
// ============================================================================

export const SuggestionNamespaceSchema = z.enum(["core", "agent_ready"]);
export type SuggestionNamespace = z.infer<typeof SuggestionNamespaceSchema>;

export const SuggestionImpactSchema = z.enum(["high", "medium", "low"]);
export type SuggestionImpact = z.infer<typeof SuggestionImpactSchema>;

export const SuggestionEvidenceSourceSchema = z.enum([
  "description",
  "metafield",
  "merchant",
  "ai_inferred",
  "specification_sheet",
  "variant_option",
  "title",
]);
export type SuggestionEvidenceSource = z.infer<
  typeof SuggestionEvidenceSourceSchema
>;

export const SuggestionEvidenceSchema = z.object({
  /** Source origin of the evidence */
  source: SuggestionEvidenceSourceSchema,
  /** Source field name (e.g. "description", "missing_fact_form") */
  field: z.string(),
  /** Exact quote or prompt justification proving the fact */
  quote: z.string(),
});
export type SuggestionEvidence = z.infer<typeof SuggestionEvidenceSchema>;

/**
 * Unified Suggestion Schema:
 * Compatible with Rakshitha's `Suggestion` type and `CatalogProposal.proposalJson`.
 * Adds `impact`, `confidence`, and explicit `namespace: "core" | "agent_ready"`.
 */
export const UnifiedSuggestionSchema = z.object({
  /** Shopify Product GID (e.g. "gid://shopify/Product/123456") */
  productId: z.string(),

  /** Current product title for merchant readability */
  productTitle: z.string(),

  /**
   * Target variant GID if this fix applies to a specific variant (e.g. barcode, SKU).
   * Null if product-level (e.g. title, description, product-level metafield).
   */
  variantId: z.string().nullable().default(null),

  /** Variant title (e.g. "Default Title" or "115V / Natural Gas") or null */
  variantTitle: z.string().nullable().default(null),

  /**
   * Logical target field name:
   *  - Core: "title", "descriptionHtml", "barcode", "sku", "vendor", "productType"
   *  - Metafield: "voltage", "electrical_phase", "btu_per_hour", "refrigerant", etc.
   */
  field: z.string(),

  /**
   * Namespace:
   *  - "core": Native Shopify fields (title, descriptionHtml, barcode, sku)
   *  - "agent_ready": Custom vertical metafields (voltage, phase, refrigerant, etc.)
   */
  namespace: z.string(),

  /** Metafield key or core attribute key */
  key: z.string(),

  /** Shopify GraphQL type ("single_line_text_field", "number_decimal", etc.) */
  type: z.string(),

  /** Current value in Shopify store (null if empty/missing) */
  expectedBefore: z.string().nullable().default(null),

  /** Proposed improved value */
  proposedValue: z.string(),

  /** Ground truth evidence backing this proposal */
  evidence: SuggestionEvidenceSchema,

  /** SHA-256 snapshot hash of product data at scan time (for stale-edit detection) */
  snapshotHash: z.string(),

  /** Whether this proposal is immediately eligible for one-click approval */
  eligible: z.boolean().default(true),

  /** Explanation shown to the merchant in Polaris review queue */
  reason: z.string(),

  /**
   * Impact tier for sorting:
   *  - "high": Missing GTIN/barcode, missing title structure, missing core utility hookup
   *  - "medium": Incomplete description, dimensions, secondary specs
   *  - "low": Alt text, cosmetic refinements
   */
  impact: SuggestionImpactSchema.default("medium"),

  /**
   * Calibrated confidence score (0.0 to 1.0):
   *  - 1.0: Exact deterministic quote from manufacturer specs
   *  - 0.9+: High-confidence validated AI transformation
   *  - <0.8: Requires merchant review before approval
   */
  confidence: z.number().min(0).max(1).default(1.0),
});

export type UnifiedSuggestion = z.infer<typeof UnifiedSuggestionSchema>;

// ============================================================================
// 4. HELPER CONSTRUCTORS & TARGET KEY BUILDER
// ============================================================================

/**
 * Standard indexing targetKey matching Rakshitha's database schema in PR #4:
 * `${productId}/${variantId ?? "product"}/${field}`
 */
export function buildTargetKey(
  suggestion: Pick<UnifiedSuggestion, "productId" | "variantId" | "field">,
): string {
  return `${suggestion.productId}/${suggestion.variantId ?? "product"}/${suggestion.field}`;
}

/**
 * Factory helper for CORE field proposals (Title, Description, Barcode, etc.)
 */
export function formatCoreSuggestion(params: {
  productId: string;
  productTitle: string;
  variantId?: string | null;
  variantTitle?: string | null;
  field: "title" | "descriptionHtml" | "barcode" | "sku" | "vendor" | "productType";
  expectedBefore: string | null;
  proposedValue: string;
  quote: string;
  snapshotHash: string;
  reason: string;
  impact?: SuggestionImpact;
  confidence?: number;
}): UnifiedSuggestion {
  const typeMap: Record<string, string> = {
    title: "single_line_text_field",
    descriptionHtml: "multi_line_text_field",
    barcode: "single_line_text_field",
    sku: "single_line_text_field",
    vendor: "single_line_text_field",
    productType: "single_line_text_field",
  };

  return UnifiedSuggestionSchema.parse({
    productId: params.productId,
    productTitle: params.productTitle,
    variantId: params.variantId ?? null,
    variantTitle: params.variantTitle ?? null,
    field: params.field,
    namespace: "core",
    key: params.field,
    type: typeMap[params.field] ?? "single_line_text_field",
    expectedBefore: params.expectedBefore,
    proposedValue: params.proposedValue,
    evidence: {
      source: "title",
      field: params.field,
      quote: params.quote,
    },
    snapshotHash: params.snapshotHash,
    eligible: true,
    reason: params.reason,
    impact: params.impact ?? "high",
    confidence: params.confidence ?? 1.0,
  });
}

/**
 * Factory helper for VERTICAL METAFIELD proposals (Voltage, Phase, Refrigerant, etc.)
 */
export function formatMetafieldSuggestion(params: {
  productId: string;
  productTitle: string;
  variantId?: string | null;
  variantTitle?: string | null;
  attributeKey: keyof typeof FOODSERVICE_ATTRIBUTES | string;
  expectedBefore: string | null;
  proposedValue: string;
  evidenceSource?: SuggestionEvidenceSource;
  quote: string;
  snapshotHash: string;
  reason: string;
  eligible?: boolean;
  impact?: SuggestionImpact;
  confidence?: number;
}): UnifiedSuggestion {
  const definition = FOODSERVICE_ATTRIBUTES[params.attributeKey];
  const fieldKey = definition ? definition.key : params.attributeKey;
  const fieldType = definition ? definition.type : "single_line_text_field";

  // Auto-assign high impact to mandatory AI readiness attributes (voltage, phase, refrigerant, dimensions)
  const defaultImpact: SuggestionImpact = definition?.requiredForAiReadiness
    ? "high"
    : "medium";

  return UnifiedSuggestionSchema.parse({
    productId: params.productId,
    productTitle: params.productTitle,
    variantId: params.variantId ?? null,
    variantTitle: params.variantTitle ?? null,
    field: fieldKey,
    namespace: "agent_ready",
    key: fieldKey,
    type: fieldType,
    expectedBefore: params.expectedBefore,
    proposedValue: params.proposedValue,
    evidence: {
      source: params.evidenceSource ?? "description",
      field: "description",
      quote: params.quote,
    },
    snapshotHash: params.snapshotHash,
    eligible: params.eligible ?? true,
    reason: params.reason,
    impact: params.impact ?? defaultImpact,
    confidence: params.confidence ?? 1.0,
  });
}
