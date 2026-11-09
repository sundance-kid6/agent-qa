/**
 * engine/checks/product-scanners.ts
 *
 * Product Readiness Scanners — Phase A, Lines 32–39 of engine-phased-plan.md
 *
 * Seven deterministic checks that evaluate a canonical EngineProduct and emit
 * structured ScannerFinding records. These findings are:
 *  - Displayed to the merchant as the "Readiness Scan" dashboard
 *  - Used to rank and prioritize AI Fix proposals
 *  - Stored as CatalogProposal source data for the approval queue
 *
 * Rules:
 *  - Every scanner is a pure function: (EngineProduct) => ScannerFinding[]
 *  - No network, Prisma, React, or Shopify session imports.
 *  - Findings are deterministic: identical inputs always produce identical output.
 *  - "Never invent facts" — scanners flag absence but never fabricate values.
 */

import type { EngineProduct } from "../data/product.js";
import { stripHtmlToText } from "../parsers/public-storefront.js";

// ============================================================================
// 1. SCANNER FINDING TYPES
// ============================================================================

/**
 * Severity of a readiness gap.
 *
 * - critical  Missing data that will cause AI agents to filter this product out
 *             entirely (e.g. no title, missing GTIN on a physical product).
 * - warning   Data is present but thin, inconsistent, or hard for agents to parse.
 * - info      Improvement opportunity that improves ranking but is not a blocker.
 */
export type FindingSeverity = "critical" | "warning" | "info";

/**
 * Which of the seven readiness check categories generated this finding.
 * Maps directly to the seven bullet points in engine-phased-plan.md § Phase A.
 */
export type FindingCategory =
  | "title_clarity"
  | "description_completeness"
  | "category_and_attributes"
  | "variant_consistency"
  | "alt_text_coverage"
  | "identifiers_and_gtin"
  | "agents_md";

/** A single readiness gap identified on a product or variant. */
export interface ScannerFinding {
  /** Which scanner produced this finding. */
  category: FindingCategory;
  /** Severity tier. */
  severity: FindingSeverity;
  /**
   * Short human-readable label shown in the Polaris scan results table.
   * Example: "Title too short (3 words)"
   */
  label: string;
  /**
   * Longer explanation shown in the Polaris fix drawer.
   * Should tell the merchant *why* this matters for AI agents.
   */
  detail: string;
  /**
   * Optional: target field for a follow-up AI fix proposal.
   * Matches UnifiedSuggestion.field values.
   */
  field?: string;
  /**
   * Optional: variant GID if the finding is variant-specific.
   * Null/omitted for product-level findings.
   */
  variantId?: string | null;
  /** Optional: the offending value or excerpt for display in the diff drawer. */
  currentValue?: string | null;
}

/** Aggregated result of running all scanners against a single product. */
export interface ProductScanResult {
  productId: string;
  productTitle: string;
  findings: ScannerFinding[];
  /** Count by severity for quick dashboard summary. */
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  /**
   * 0–100 readiness score.
   * Deductions are applied per finding using SEVERITY_DEDUCTIONS.
   * Score is floored at 0.
   */
  readinessScore: number;
}

// ============================================================================
// 2. SCORING DEDUCTIONS
// ============================================================================

/** Points deducted from 100 per finding severity. */
const SEVERITY_DEDUCTIONS: Record<FindingSeverity, number> = {
  critical: 15,
  warning: 7,
  info: 2,
};

// ============================================================================
// 3. TITLE CLARITY & LENGTH SCANNER
// ============================================================================

/** Minimum acceptable title word count before a warning is issued. */
const TITLE_MIN_WORDS = 3;
/** Maximum title length in characters before a warning about truncation. */
const TITLE_MAX_CHARS = 255;
/** Words that signal keyword stuffing. */
const KEYWORD_STUFFING_THRESHOLD = 3; // same keyword repeated ≥ N times

/**
 * Scan 1: Title Clarity & Length
 *
 * Checks for:
 *  - Completely missing title (critical)
 *  - Very short title (< 3 meaningful words) — warning
 *  - Excessively long title (> 255 chars) — warning
 *  - Cryptic model-number-only title (warning)
 *  - Keyword stuffing (same word ≥ 3 times) — warning
 */
export function scanTitleClarity(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];
  const title = product.title.trim();

  if (!title || title.length === 0) {
    findings.push({
      category: "title_clarity",
      severity: "critical",
      label: "Product title is missing",
      detail:
        "AI shopping agents use the product title as the primary signal for search matching. " +
        "A missing title means the product will never surface in agent queries.",
      field: "title",
      currentValue: null,
    });
    return findings; // No point running further title checks
  }

  // Word count (split on whitespace, filter empty tokens)
  const words = title.split(/\s+/).filter((w) => w.length > 0);

  if (words.length < TITLE_MIN_WORDS) {
    findings.push({
      category: "title_clarity",
      severity: "warning",
      label: `Title too short (${words.length} word${words.length === 1 ? "" : "s"})`,
      detail:
        "Titles with fewer than 3 words give AI agents almost no context for query matching. " +
        "Include brand, product type, and at least one key specification.",
      field: "title",
      currentValue: title,
    });
  }

  if (title.length > TITLE_MAX_CHARS) {
    findings.push({
      category: "title_clarity",
      severity: "warning",
      label: `Title too long (${title.length} characters)`,
      detail:
        `Shopify truncates display titles above 255 characters and some AI catalog integrations ` +
        `may also truncate at this boundary. Shorten to under 255 characters.`,
      field: "title",
      currentValue: title.slice(0, 80) + "…",
    });
  }

  // Cryptic model-number-only title: no spaces and all-caps/digits/dashes
  const isCrypticModelNumber =
    words.length <= 2 &&
    /^[A-Z0-9\-_./#]+$/.test(title.replace(/\s/g, ""));

  if (isCrypticModelNumber) {
    findings.push({
      category: "title_clarity",
      severity: "warning",
      label: "Title appears to be a bare model number",
      detail:
        "Titles like \"ATFS-40-NG\" tell a buyer nothing without brand, product type, and " +
        "specifications. AI agents cannot match vague model numbers to natural-language queries. " +
        "Use the GEO format: [Brand] [Model] [Product Type] [Core Spec] [Certification].",
      field: "title",
      currentValue: title,
    });
  }

  // Keyword stuffing: same lowercased word appears ≥ threshold times
  const wordFreq: Record<string, number> = {};
  for (const word of words) {
    const lower = word.toLowerCase().replace(/[^a-z]/g, "");
    if (lower.length > 2) {
      wordFreq[lower] = (wordFreq[lower] ?? 0) + 1;
    }
  }
  const stuffedWords = Object.entries(wordFreq)
    .filter(([, count]) => count >= KEYWORD_STUFFING_THRESHOLD)
    .map(([word]) => word);

  if (stuffedWords.length > 0) {
    findings.push({
      category: "title_clarity",
      severity: "warning",
      label: `Possible keyword stuffing: "${stuffedWords.join('", "')}" repeated`,
      detail:
        "Repeating the same keyword in the title can suppress your products in AI catalog results " +
        "and may violate Shopify's listing quality guidelines.",
      field: "title",
      currentValue: title,
    });
  }

  return findings;
}

// ============================================================================
// 4. DESCRIPTION COMPLETENESS SCANNER
// ============================================================================

/** Plain-text description length below which a warning is issued. */
const DESC_MIN_CHARS_WARNING = 100;
/** Below this, a critical finding is issued. */
const DESC_MIN_CHARS_CRITICAL = 20;
/** Minimum number of distinct spec-like tokens (number + unit pairs) for a "structured" description. */
const DESC_MIN_SPEC_TOKENS = 1;

/**
 * Scan 2: Description Completeness
 *
 * Checks for:
 *  - Null / completely empty description (critical)
 *  - Very thin plain-text description < 20 chars (critical)
 *  - Short description < 100 chars (warning)
 *  - Description contains no structured specifications (warning)
 */
export function scanDescriptionCompleteness(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];
  const html = product.descriptionHtml;

  if (!html || html.trim().length === 0) {
    findings.push({
      category: "description_completeness",
      severity: "critical",
      label: "Product description is missing",
      detail:
        "AI agents rely on the product description to answer buyer questions about specifications, " +
        "use cases, and compatibility. Without a description the product will score poorly across " +
        "all AI catalog evaluations.",
      field: "descriptionHtml",
      currentValue: null,
    });
    return findings;
  }

  const plainText = stripHtmlToText(html);

  if (plainText.length < DESC_MIN_CHARS_CRITICAL) {
    findings.push({
      category: "description_completeness",
      severity: "critical",
      label: `Description is too thin (${plainText.length} characters of text)`,
      detail:
        "The description contains almost no readable text after stripping HTML markup. " +
        "AI agents cannot extract useful information from placeholder or decoration-only HTML.",
      field: "descriptionHtml",
      currentValue: plainText || null,
    });
    return findings;
  }

  if (plainText.length < DESC_MIN_CHARS_WARNING) {
    findings.push({
      category: "description_completeness",
      severity: "warning",
      label: `Description is very short (${plainText.length} characters)`,
      detail:
        "Short descriptions provide minimal signal for AI shopping agents. " +
        "Aim for at least 100 characters of plain text that covers key specifications, " +
        "use cases, and distinguishing features.",
      field: "descriptionHtml",
      currentValue: plainText,
    });
  }

  // Check for at least one spec-like token: a number followed immediately by a unit
  // e.g. "115V", "60Hz", "30,000 BTU", "36-inch", "208 volt"
  const hasStructuredSpecs =
    DESC_MIN_SPEC_TOKENS > 0 &&
    /\b\d[\d,.]*([ \t]*(?:V|W|A|Hz|BTU|BTU\/hr|lbs?|kg|in|inch|inches|ft|cm|mm|°F|°C|kW|ph|amp|amps|volt|volts|watt|watts|gallon|quart|cu\.?\s*ft\.?))\b/i.test(
      plainText,
    );

  if (!hasStructuredSpecs && plainText.length < 300) {
    findings.push({
      category: "description_completeness",
      severity: "warning",
      label: "Description lacks structured specifications",
      detail:
        "No unit-based specifications (voltage, dimensions, capacity, etc.) were detected in the " +
        "description. AI agents use structured specifications to match compliance-gated buyer queries " +
        "like \"NSF-certified 36-inch range under $3,000\". Add a spec table or bulleted spec list.",
      field: "descriptionHtml",
      currentValue: null,
    });
  }

  return findings;
}

// ============================================================================
// 5. CATEGORY MAPPING & VERTICAL ATTRIBUTES SCANNER
// ============================================================================

/** Minimum number of vertical attribute metafield values expected for readiness. */
const MIN_VERTICAL_ATTRIBUTES = 2;

/**
 * Required `agent_ready` metafield keys for the foodservice vertical.
 * These match FOODSERVICE_ATTRIBUTES where `requiredForAiReadiness: true`.
 */
const REQUIRED_AI_READINESS_ATTRIBUTES = [
  "voltage",
  "electrical_phase",
  "btu_per_hour",
  "refrigerant",
  "width_in",
  "depth_in",
  "height_in",
  "certifications",
] as const;

/**
 * Scan 3: Category Mapping & Vertical Attributes
 *
 * Checks for:
 *  - Missing productType / Shopify taxonomy category (warning)
 *  - Missing vendor / brand field (warning)
 *  - Fewer than MIN_VERTICAL_ATTRIBUTES agent_ready metafield values (warning)
 *  - Each individually required AI-readiness attribute that is absent (info per missing attr)
 */
export function scanCategoryAndAttributes(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];

  // 3a. Product type / taxonomy category
  if (!product.productType || product.productType.trim().length === 0) {
    findings.push({
      category: "category_and_attributes",
      severity: "warning",
      label: "Product category is not set",
      detail:
        "Shopify uses the product type to route products into the Global Catalog taxonomy. " +
        "Without a standard category, AI agents cannot filter by product class and your store " +
        "may be excluded from category-scoped searches.",
      field: "productType",
      currentValue: null,
    });
  }

  // 3b. Vendor / brand
  if (!product.vendor || product.vendor.trim().length === 0) {
    findings.push({
      category: "category_and_attributes",
      severity: "warning",
      label: "Brand / vendor is not set",
      detail:
        "Brand is a primary filter in AI shopping agent queries (e.g. \"Atosa prep table\"). " +
        "Without a vendor name, brand-specific queries will not match this product.",
      field: "vendor",
      currentValue: null,
    });
  }

  // 3c. Count vertical metafield attributes present in the product
  const presentAttributeKeys = Object.keys(product.attributes).filter(
    (k) => product.attributes[k] && product.attributes[k].trim().length > 0,
  );

  const presentRequiredKeys = REQUIRED_AI_READINESS_ATTRIBUTES.filter(
    (key) => presentAttributeKeys.includes(key),
  );

  if (presentRequiredKeys.length < MIN_VERTICAL_ATTRIBUTES) {
    findings.push({
      category: "category_and_attributes",
      severity: "warning",
      label: `Missing vertical specifications (${presentRequiredKeys.length} of ${REQUIRED_AI_READINESS_ATTRIBUTES.length} required attributes present)`,
      detail:
        "Compliance-gated buyer queries (\"NSF-certified 115V range\") require structured " +
        "metafields in the agent_ready namespace. Fewer than 2 required fields are populated " +
        "for this product, which will cause it to be filtered out in filtered AI searches.",
      field: "attributes",
      currentValue: null,
    });
  }

  // 3d. Info-level finding per individually missing required attribute
  for (const key of REQUIRED_AI_READINESS_ATTRIBUTES) {
    if (!presentAttributeKeys.includes(key)) {
      findings.push({
        category: "category_and_attributes",
        severity: "info",
        label: `Missing required attribute: ${key}`,
        detail:
          `The "${key}" attribute is required for AI agent readiness in the commercial ` +
          `foodservice vertical. Its absence reduces the product's compliance score and ` +
          `discoverability in specification-driven queries.`,
        field: key,
        currentValue: null,
      });
    }
  }

  return findings;
}

// ============================================================================
// 6. VARIANT CONSISTENCY & DUPLICATES SCANNER
// ============================================================================

/**
 * Scan 4: Variant Consistency & Duplicates
 *
 * Checks for:
 *  - Duplicate variant titles within a product (critical per duplicate)
 *  - Variants with no SKU set (warning per variant)
 *  - Variants with a price of "0.00" or null (warning)
 *  - Single-variant product still named "Default Title" with no meaningful options (info)
 */
export function scanVariantConsistency(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];
  const variants = product.variants;

  // 4a. Duplicate variant titles
  const titlesSeen = new Map<string, string>(); // normalized title → first variantId
  for (const v of variants) {
    const normalized = v.title.trim().toLowerCase();
    if (titlesSeen.has(normalized)) {
      findings.push({
        category: "variant_consistency",
        severity: "critical",
        label: `Duplicate variant title: "${v.title}"`,
        detail:
          "Two variants share the same title. AI agents cannot distinguish between them and " +
          "buyers will be unable to select the correct option. Rename or merge duplicate variants.",
        variantId: v.id,
        currentValue: v.title,
      });
    } else {
      titlesSeen.set(normalized, v.id);
    }
  }

  // 4b. Variants with missing SKU
  for (const v of variants) {
    if (!v.sku || v.sku.trim().length === 0) {
      findings.push({
        category: "variant_consistency",
        severity: "warning",
        label: `Variant "${v.title}" has no SKU`,
        detail:
          "SKUs are used for inventory matching and fulfillment. Missing SKUs make it harder " +
          "for AI checkout agents to verify stock availability for specific variants.",
        field: "sku",
        variantId: v.id,
        currentValue: null,
      });
    }
  }

  // 4c. Variants with zero or null price
  for (const v of variants) {
    const price = v.price ? parseFloat(v.price) : null;
    if (price === null || price === 0) {
      findings.push({
        category: "variant_consistency",
        severity: "warning",
        label: `Variant "${v.title}" has no price set`,
        detail:
          "AI shopping agents filter products by price. A missing or zero-dollar price will " +
          "cause the product to appear free or excluded from price-range queries.",
        field: "price",
        variantId: v.id,
        currentValue: v.price,
      });
    }
  }

  // 4d. Single-variant product still named "Default Title"
  if (
    variants.length === 1 &&
    variants[0].title.trim().toLowerCase() === "default title"
  ) {
    findings.push({
      category: "variant_consistency",
      severity: "info",
      label: 'Single variant is named "Default Title"',
      detail:
        "Shopify uses \"Default Title\" as a placeholder for single-variant products. " +
        "This is acceptable, but if the product has specific configuration options (color, size, " +
        "voltage), consider adding proper variant options for better AI agent matching.",
      variantId: variants[0].id,
      currentValue: variants[0].title,
    });
  }

  return findings;
}

// ============================================================================
// 7. ALT TEXT COVERAGE SCANNER
// ============================================================================

/**
 * Scan 5: Alt Text Coverage
 *
 * Checks for:
 *  - No images at all (warning)
 *  - Images with null or empty alt text (warning per image)
 *  - Alt text that is too generic (info) — single word or fewer than 10 chars
 */
export function scanAltTextCoverage(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];
  const images = product.images;

  if (images.length === 0) {
    findings.push({
      category: "alt_text_coverage",
      severity: "warning",
      label: "Product has no images",
      detail:
        "Products without images are penalized in AI catalog rankings. " +
        "Visual AI agents use product images for recognition and can extract information from " +
        "product photography (e.g. certifications visible on nameplates).",
      currentValue: null,
    });
    return findings;
  }

  let missingAltCount = 0;
  let genericAltCount = 0;

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const alt = img.altText;

    if (!alt || alt.trim().length === 0) {
      missingAltCount++;
    } else if (alt.trim().length < 10 || alt.trim().split(/\s+/).length < 2) {
      genericAltCount++;
    }
  }

  if (missingAltCount > 0) {
    findings.push({
      category: "alt_text_coverage",
      severity: "warning",
      label: `${missingAltCount} image${missingAltCount === 1 ? "" : "s"} missing alt text`,
      detail:
        "Alt text is used by visual AI crawlers and assistive technologies to understand what " +
        "each image shows. Without it, AI agents cannot correlate images with product details " +
        "such as certifications visible on the product nameplate.",
      field: "images",
      currentValue: null,
    });
  }

  if (genericAltCount > 0) {
    findings.push({
      category: "alt_text_coverage",
      severity: "info",
      label: `${genericAltCount} image${genericAltCount === 1 ? "" : "s"} with generic alt text`,
      detail:
        "Very short or single-word alt text (e.g. \"image\", \"product\") provides minimal " +
        "context for AI agents. Descriptive alt text should include brand, model, angle, and " +
        "any visible certifications (e.g. \"Atosa ATFS-40 floor fryer, right-side view, NSF label visible\").",
      field: "images",
      currentValue: null,
    });
  }

  return findings;
}

// ============================================================================
// 8. IDENTIFIERS & GTIN SCANNER
// ============================================================================

/**
 * Scan 6: Identifiers & GTIN
 *
 * Checks for:
 *  - Variants missing barcode / GTIN (critical per variant — required for Shopify Catalog)
 *  - Missing SKU (warning — de-duplicated from variant scanner, only emitted at product level
 *    if ALL variants lack a SKU)
 *  - Missing vendor / brand (already reported by Category scanner, so skipped here)
 *
 * Note: barcode coverage is surfaced at variant level because a single product may have
 * multiple variants (e.g. 115V / 208V) each needing their own GTIN.
 */
export function scanIdentifiersAndGtin(product: EngineProduct): ScannerFinding[] {
  const findings: ScannerFinding[] = [];
  const variants = product.variants;

  for (const v of variants) {
    const barcode = v.barcode;

    if (!barcode || barcode.trim().length === 0) {
      findings.push({
        category: "identifiers_and_gtin",
        severity: "critical",
        label: `Variant "${v.title}" is missing GTIN/barcode`,
        detail:
          "Shopify Catalog eligibility and Google Shopping both require GTINs (UPC-12, EAN-13, " +
          "ISBN, etc.) for most physical product categories. Without a GTIN, this variant will be " +
          "excluded from AI-driven catalog syndication and comparison-shopping engines.",
        field: "barcode",
        variantId: v.id,
        currentValue: null,
      });
    } else {
      // Validate GTIN format: 8, 12, 13, or 14 numeric digits
      const digits = barcode.replace(/\s/g, "");
      const isValidGtinFormat =
        /^\d{8}$/.test(digits) ||    // GTIN-8
        /^\d{12}$/.test(digits) ||   // UPC-A / GTIN-12
        /^\d{13}$/.test(digits) ||   // EAN-13 / GTIN-13
        /^\d{14}$/.test(digits);     // GTIN-14

      if (!isValidGtinFormat) {
        findings.push({
          category: "identifiers_and_gtin",
          severity: "warning",
          label: `Variant "${v.title}" barcode is not a valid GTIN format`,
          detail:
            `Barcode "${barcode}" does not match a standard GTIN format (GTIN-8, UPC-12, ` +
            `EAN-13, or GTIN-14). Non-standard barcodes may be rejected by Shopify Catalog ` +
            `and Google Shopping. Verify the barcode against official manufacturer documentation.`,
          field: "barcode",
          variantId: v.id,
          currentValue: barcode,
        });
      }
    }
  }

  return findings;
}

// ============================================================================
// 9. AGENTS.MD SCANNER
// ============================================================================

/**
 * Default Shopify agents.md template fingerprints.
 * These partial strings identify an unmodified template.
 */
const AGENTS_MD_DEFAULT_FINGERPRINTS: readonly string[] = [
  "This is a default Shopify agents.md file",
  "This file provides guidance for AI agents",
  "[Store Name]",
  "[Insert ",
  "[Add ",
  "AGENTS_MD_UNCONFIGURED",
];

/**
 * Scan 7: agents.md Check
 *
 * This scanner operates on a string rather than an EngineProduct, because the
 * `agents.md` file is a store-level artifact fetched separately from product data.
 *
 * Checks for:
 *  - agents.md not present / 404 (warning)
 *  - agents.md matches the Shopify default unmodified template (warning)
 *  - agents.md is present and customized (no finding — that's good)
 *
 * Usage:
 *   const findings = scanAgentsMd({
 *     present: directives.agentsMd.present,
 *     isDefaultTemplate: directives.agentsMd.isDefaultTemplate,
 *     content: directives.agentsMd.content,
 *   });
 */
export interface AgentsMdInput {
  present: boolean;
  isDefaultTemplate: boolean;
  content: string | null;
}

export function scanAgentsMd(input: AgentsMdInput): ScannerFinding[] {
  const findings: ScannerFinding[] = [];

  if (!input.present) {
    findings.push({
      category: "agents_md",
      severity: "warning",
      label: "agents.md file is missing",
      detail:
        "Shopify generates a default agents.md at /agents.md for every store. If yours is " +
        "returning 404, it may have been suppressed or the store uses a headless setup. " +
        "A missing agents.md means AI agents cannot read your store's self-description, " +
        "contact info, or shopping instructions.",
      currentValue: null,
    });
    return findings;
  }

  // Cross-check with known fingerprints in addition to the pre-parsed flag
  const content = input.content ?? "";
  const matchedFingerprint = AGENTS_MD_DEFAULT_FINGERPRINTS.some((fp) =>
    content.includes(fp),
  );

  if (input.isDefaultTemplate || matchedFingerprint) {
    findings.push({
      category: "agents_md",
      severity: "warning",
      label: "agents.md is Shopify's unmodified default template",
      detail:
        "Your /agents.md file still contains Shopify's placeholder template text with bracketed " +
        "fields like [Store Name]. AI agents that read this file will receive generic, unhelpful " +
        "information about your store. Customize it with your actual store description, return " +
        "policy summary, shipping details, and product specialties.",
      currentValue:
        content.length > 0 ? content.slice(0, 120) + (content.length > 120 ? "…" : "") : null,
    });
  }

  return findings;
}

// ============================================================================
// 10. ORCHESTRATOR: RUN ALL PRODUCT SCANNERS
// ============================================================================

/**
 * Run all seven product-level readiness scanners on a single EngineProduct.
 *
 * The `agentsMdInput` parameter is optional — when provided, the agents.md
 * finding is included in the product's scan result (since agents.md is a
 * store-level resource that affects all products equally).
 *
 * Returns a fully computed ProductScanResult with per-category findings and a
 * 0–100 readiness score.
 */
export function runProductScanners(
  product: EngineProduct,
  agentsMdInput?: AgentsMdInput,
): ProductScanResult {
  const severityOrder: Record<FindingSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  const allFindings: ScannerFinding[] = [
    ...scanTitleClarity(product),
    ...scanDescriptionCompleteness(product),
    ...scanCategoryAndAttributes(product),
    ...scanVariantConsistency(product),
    ...scanAltTextCoverage(product),
    ...scanIdentifiersAndGtin(product),
    ...(agentsMdInput ? scanAgentsMd(agentsMdInput) : []),
  ].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  let criticalCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  let totalDeduction = 0;

  for (const f of allFindings) {
    switch (f.severity) {
      case "critical":
        criticalCount++;
        totalDeduction += SEVERITY_DEDUCTIONS.critical;
        break;
      case "warning":
        warningCount++;
        totalDeduction += SEVERITY_DEDUCTIONS.warning;
        break;
      case "info":
        infoCount++;
        totalDeduction += SEVERITY_DEDUCTIONS.info;
        break;
    }
  }

  const readinessScore = Math.max(0, 100 - totalDeduction);

  return {
    productId: product.id,
    productTitle: product.title,
    findings: allFindings,
    criticalCount,
    warningCount,
    infoCount,
    readinessScore,
  };
}

/**
 * Convenience wrapper: scan an array of products and return all results.
 * Products are processed in order; no parallelism to keep this pure and testable.
 */
export function runBatchProductScanners(
  products: EngineProduct[],
  agentsMdInput?: AgentsMdInput,
): ProductScanResult[] {
  return products.map((p) => runProductScanners(p, agentsMdInput));
}
