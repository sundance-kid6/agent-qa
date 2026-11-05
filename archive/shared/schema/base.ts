import { z } from "zod";

/**
 * Field-level evidence wrapper.
 * Every safety-critical or electrical spec is wrapped in this container to provide
 * exact citation tracking for Rakshitha's Polaris Side-by-Side Diff Drawer tooltips.
 */
export const EvidenceSchema = <T extends z.ZodTypeAny>(valueSchema: T) =>
  z.object({
    value: valueSchema,
    source: z.enum(["PRODUCT_TEXT", "PDF_SPEC_SHEET", "UNVERIFIED"]),
    quote: z.string().describe("Exact snippet or table row confirming this specification"),
  });

export type Evidence<T> = {
  value: T;
  source: "PRODUCT_TEXT" | "PDF_SPEC_SHEET" | "UNVERIFIED";
  quote: string;
};

/**
 * Variant-level spec overrides.
 * In commercial equipment, multi-variant products (e.g. 1-door 115V vs 3-door 208V)
 * require variant-specific electrical ratings and dimensions.
 */
export const VariantOverrideSchema = z.object({
  variant_id: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  voltage: EvidenceSchema(z.string().nullable()).optional(),
  electrical_phase: EvidenceSchema(z.enum(["1-Phase", "3-Phase"]).nullable()).optional(),
  plug_type_nema: EvidenceSchema(z.string().nullable()).optional(),
  dimensions_wxdxh: z
    .object({
      width_in: z.number().nullable(),
      depth_in: z.number().nullable(),
      height_in: z.number().nullable(),
    })
    .optional(),
  capacity: z.string().nullable().optional(),
});

export type VariantOverride = z.infer<typeof VariantOverrideSchema>;

/**
 * Base Product Schema: Shared identity and descriptive attributes across all verticals.
 */
export const BaseProductSchema = z.object({
  clean_title: z.string().describe("Standardized GEO title: [Brand] [Model] [Size] [Type] - [Power/Spec], [Cert]"),
  brand: z.string().nullable().describe("Manufacturer brand name"),
  model_number: z.string().nullable().describe("Primary model or series number"),
  dimensions_wxdxh: z.object({
    width_in: z.number().nullable().describe("Width in inches"),
    depth_in: z.number().nullable().describe("Depth in inches"),
    height_in: z.number().nullable().describe("Height in inches"),
  }),
  capacity_or_size: z.string().nullable().describe("e.g. '40 lb', '49 cu. ft.', '36-inch'"),
  enriched_description_html: z.string().describe("HTML product description with formatted technical spec table"),
  image_alt_text: z.string().describe("Descriptive alt text for visual search & accessibility"),
  readiness_score: z.number().min(0).max(100).describe("0-100 Catalog Readiness Score"),
  missing_critical_specs: z.array(z.string()).describe("List of missing compliance/operational specs"),
  confidence_score: z.number().min(0).max(1).describe("Model confidence score between 0.0 and 1.0"),
  variants: z.array(VariantOverrideSchema).optional().describe("Variant-level overrides for multi-model listings"),
});

export type BaseProduct = z.infer<typeof BaseProductSchema>;
