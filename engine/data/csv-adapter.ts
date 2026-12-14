/**
 * engine/data/csv-adapter.ts
 *
 * Converts a Shopify standard product CSV export into EngineProduct[].
 *
 * Shopify's CSV format: each logical product spans multiple rows — the first
 * row carries the product-level fields (title, description, vendor, etc.) and
 * each subsequent row shares the same Handle but adds a new variant. This
 * adapter groups those rows before assembling EngineProduct objects.
 *
 * Column names match the official Shopify Products CSV export exactly
 * (Admin › Products › Export › All products › CSV).
 *
 * Rules:
 *  - No Shopify session, Prisma, or HTTP import lives here.
 *  - Strips HTML from Description only where the Engine needs plain text; the
 *    full HTML is preserved in descriptionHtml.
 *  - Any column not part of the core Shopify schema is treated as a free-form
 *    attribute (e.g. "Color", "Material", "Wattage") and stored in attributes.
 */

import Papa from "papaparse";
import {
  EngineProductSchema,
  type EngineProduct,
  type EngineVariant,
  type EngineImage,
} from "./product.js";

// ---------------------------------------------------------------------------
// Known Shopify CSV column names
// ---------------------------------------------------------------------------
/** All columns that have a dedicated field in EngineProduct / EngineVariant. */
const KNOWN_COLUMNS = new Set([
  "Handle",
  "Title",
  "Body (HTML)",
  "Vendor",
  "Product Category",
  "Type",
  "Tags",
  "Published",
  "Option1 Name",
  "Option1 Value",
  "Option2 Name",
  "Option2 Value",
  "Option3 Name",
  "Option3 Value",
  "Variant SKU",
  "Variant Grams",
  "Variant Inventory Tracker",
  "Variant Inventory Qty",
  "Variant Inventory Policy",
  "Variant Fulfillment Service",
  "Variant Price",
  "Variant Compare At Price",
  "Variant Requires Shipping",
  "Variant Taxable",
  "Variant Barcode",
  "Image Src",
  "Image Position",
  "Image Alt Text",
  "Gift Card",
  "SEO Title",
  "SEO Description",
  "Google Shopping / Google Product Category",
  "Google Shopping / Gender",
  "Google Shopping / Age Group",
  "Google Shopping / MPN",
  "Google Shopping / AdWords Grouping",
  "Google Shopping / AdWords Labels",
  "Google Shopping / Condition",
  "Google Shopping / Custom Product",
  "Google Shopping / Custom Label 0",
  "Google Shopping / Custom Label 1",
  "Google Shopping / Custom Label 2",
  "Google Shopping / Custom Label 3",
  "Google Shopping / Custom Label 4",
  "Variant Image",
  "Variant Weight Unit",
  "Variant Tax Code",
  "Cost per item",
  "Included / United States",
  "Price / United States",
  "Compare At Price / United States",
  "Included / International",
  "Price / International",
  "Compare At Price / International",
  "Status",
  "ID",
]);

// ---------------------------------------------------------------------------
// Raw row shape after Papa.parse
// ---------------------------------------------------------------------------
type CsvRow = Record<string, string>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeStatus(raw: unknown): "ACTIVE" | "DRAFT" | "ARCHIVED" {
  if (typeof raw !== "string") return "DRAFT";
  const s = raw.trim().toLowerCase();
  if (s === "active") return "ACTIVE";
  if (s === "draft") return "DRAFT";
  if (s === "archived") return "ARCHIVED";
  // Shopify also uses "true"/"false" in older exports for Published column
  if (s === "true" || s === "false") return s === "true" ? "ACTIVE" : "DRAFT";
  return "DRAFT";
}

function trimOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v.length > 0 ? v : null;
}

function buildVariantTitle(row: CsvRow): string {
  const parts = [
    trimOrNull(row["Option1 Value"]),
    trimOrNull(row["Option2 Value"]),
    trimOrNull(row["Option3 Value"]),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : "Default Title";
}

/**
 * Derive a synthetic product GID from the row's "ID" column if present,
 * otherwise fall back to the handle.  The Engine only requires uniqueness
 * within the import batch; the real Shopify GID is used when writing back
 * via GraphQL.
 */
function buildProductId(handle: string, row: CsvRow): string {
  const rawId = trimOrNull(row["ID"]);
  if (rawId) return `gid://shopify/Product/${rawId}`;
  return `csv://product/${handle}`;
}

// ---------------------------------------------------------------------------
// Core adapter
// ---------------------------------------------------------------------------

/**
 * Parse a Shopify standard CSV string and return an array of EngineProducts.
 *
 * @param csvText  Raw UTF-8 CSV string (the full file contents).
 * @returns        Array of validated EngineProduct objects.
 * @throws         If the CSV cannot be parsed or contains no product rows.
 */
export function fromCSV(csvText: string): EngineProduct[] {
  const trimmed = csvText.trim();
  if (!trimmed) {
    throw new Error("The CSV file contains no product rows.");
  }

  const { data, errors } = Papa.parse<CsvRow>(trimmed, {
    header: true,
    skipEmptyLines: true,
  });

  if (errors.length > 0) {
    const critical = errors.filter(
      (e) =>
        (e.type === "Quotes" || e.type === "Delimiter") &&
        e.code !== "UndetectableDelimiter",
    );
    if (critical.length > 0) {
      throw new Error(
        `CSV parse failed: ${critical.map((e) => e.message).join("; ")}`,
      );
    }
  }

  if (data.length === 0) {
    throw new Error("The CSV file contains no product rows.");
  }

  // -------------------------------------------------------------------------
  // Group rows by Handle (each Handle = one logical product)
  // -------------------------------------------------------------------------
  const groups = new Map<string, CsvRow[]>();
  for (const row of data) {
    const handle = trimOrNull(row["Handle"]);
    if (!handle) continue; // skip malformed rows
    if (!groups.has(handle)) groups.set(handle, []);
    groups.get(handle)!.push(row);
  }

  const products: EngineProduct[] = [];

  for (const [handle, rows] of groups) {
    // The first row of each group carries the product-level fields.
    const primary = rows[0];

    // ----- Product-level fields -----
    const title = trimOrNull(primary["Title"]) ?? handle;
    const descriptionHtml = trimOrNull(primary["Body (HTML)"]);
    const vendor = trimOrNull(primary["Vendor"]);
    // Shopify uses "Product Category" in newer exports, "Type" in older ones.
    const productType =
      trimOrNull(primary["Product Category"]) ?? trimOrNull(primary["Type"]);
    const status = normalizeStatus(
      primary["Status"] ?? primary["Published"] ?? "",
    );
    const id = buildProductId(handle, primary);

    // ----- Attributes: any extra column not in KNOWN_COLUMNS -----
    const attributes: Record<string, string> = {};
    for (const [col, val] of Object.entries(primary)) {
      if (
        !KNOWN_COLUMNS.has(col) &&
        !col.startsWith("__") &&
        typeof val === "string" &&
        val.trim().length > 0
      ) {
        attributes[col] = val.trim();
      }
    }

    // ----- Images: gather unique Image Src values across all rows -----
    const seenImageUrls = new Set<string>();
    const images: EngineImage[] = [];
    for (const row of rows) {
      const src = trimOrNull(row["Image Src"]);
      if (src && !seenImageUrls.has(src)) {
        seenImageUrls.add(src);
        images.push({
          url: src,
          altText: trimOrNull(row["Image Alt Text"]),
        });
      }
    }

    // ----- Variants: one per row (even if product has only one) -----
    const variants: EngineVariant[] = rows.map((row, idx) => {
      const rawQty = trimOrNull(row["Variant Inventory Qty"]);
      return {
        id: `csv://variant/${handle}/${idx}`,
        title: buildVariantTitle(row),
        sku: trimOrNull(row["Variant SKU"]),
        barcode: trimOrNull(row["Variant Barcode"]),
        price: trimOrNull(row["Variant Price"]),
        inventoryQuantity: rawQty !== null ? parseInt(rawQty, 10) : null,
      };
    });

    // Guard: at least one variant must exist (Shopify always has ≥1)
    if (variants.length === 0) continue;

    const product = EngineProductSchema.parse({
      id,
      handle,
      title,
      descriptionHtml,
      productType,
      vendor,
      attributes,
      images,
      variants,
      status,
      updatedAt: null, // CSV exports don't include this field
      source: "csv" as const,
    });

    products.push(product);
  }

  return products;
}
