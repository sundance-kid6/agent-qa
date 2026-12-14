/**
 * engine/data/product.ts
 *
 * The canonical EngineProduct schema — the single neutral format that the
 * entire Engine operates on.  Both sources (Shopify CSV export and Shopify
 * Admin GraphQL) produce this shape before any check, score, or fix runs.
 *
 * Rules:
 *  - No Shopify session, Prisma, or HTTP import lives here.
 *  - Every field that can be absent is `null`, never `undefined`.
 *  - Only plain TypeScript + Zod.
 */

import { z } from "zod";

// ---------------------------------------------------------------------------
// Image
// ---------------------------------------------------------------------------
export const EngineImageSchema = z.object({
  /** Absolute URL of the image. */
  url: z.string().url(),
  /** Alt text; null means no alt text exists (a readiness gap). */
  altText: z.string().nullable(),
});
export type EngineImage = z.infer<typeof EngineImageSchema>;

// ---------------------------------------------------------------------------
// Variant
// ---------------------------------------------------------------------------
export const EngineVariantSchema = z.object({
  /** Shopify variant GID or CSV row identifier. */
  id: z.string(),
  /** Human-readable option combination, e.g. "Red / Large". */
  title: z.string(),
  /** Stock Keeping Unit; null if absent. */
  sku: z.string().nullable(),
  /**
   * GTIN / barcode (UPC-12, EAN-13, ISBN, etc.); null if absent.
   * Absence is a scored readiness gap because Shopify Catalog eligibility
   * and Google Shopping both require GTINs for most categories.
   */
  barcode: z.string().nullable(),
  /** Listed price as a decimal string, e.g. "49.99". */
  price: z.string().nullable(),
  /** Inventory quantity at time of snapshot; null = unknown. */
  inventoryQuantity: z.number().int().nullable(),
});
export type EngineVariant = z.infer<typeof EngineVariantSchema>;

// ---------------------------------------------------------------------------
// Product (the universal "blender cup")
// ---------------------------------------------------------------------------
export const EngineProductSchema = z.object({
  /**
   * Source-agnostic identifier.
   * - From GraphQL: the Shopify GID, e.g. "gid://shopify/Product/9876543210"
   * - From CSV:     the Shopify product ID column value, same format
   */
  id: z.string(),

  /** Shopify URL handle, e.g. "atosa-atfs-40-ng-fryer". */
  handle: z.string(),

  /** Raw product title exactly as it appears in the store. */
  title: z.string(),

  /**
   * Full HTML description body.  Null means the description field is empty,
   * which is a critical readiness gap.
   */
  descriptionHtml: z.string().nullable(),

  /**
   * Shopify standard product type / taxonomy category, e.g.
   * "Commercial Kitchen > Fryers > Floor Fryers".
   * Null means no category is set.
   */
  productType: z.string().nullable(),

  /** Vendor / brand name; null if absent. */
  vendor: z.string().nullable(),

  /**
   * Free-form key/value attributes that differ by vertical.
   * Examples: { "material": "Stainless Steel", "wattage": "240W" }
   * Populated from metafields in GraphQL path, or from extra CSV columns.
   */
  attributes: z.record(z.string(), z.string()),

  /** All product images, in display order. */
  images: z.array(EngineImageSchema),

  /** All variants (at least one is always present). */
  variants: z.array(EngineVariantSchema).min(1),

  /**
   * Published status.
   *   "ACTIVE"   — live on storefront
   *   "DRAFT"    — not yet published
   *   "ARCHIVED" — hidden
   */
  status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]),

  /** ISO 8601 string at time of import; null if source did not provide it. */
  updatedAt: z.string().nullable(),

  /**
   * Which system produced this record — used for diagnostics and to route
   * write-back through the correct path.
   */
  source: z.enum(["graphql", "csv", "public_storefront"]),
});

export type EngineProduct = z.infer<typeof EngineProductSchema>;
