/**
 * tests/product-scanners.test.ts
 *
 * Unit tests for all seven Product Readiness Scanners (Phase A, engine-phased-plan.md § 32–39).
 *
 * Coverage:
 *  1. scanTitleClarity        — missing, too-short, too-long, model-number-only, keyword stuffing
 *  2. scanDescriptionCompleteness — missing, thin, short, no structured specs
 *  3. scanCategoryAndAttributes   — no productType, no vendor, missing vertical attributes
 *  4. scanVariantConsistency      — duplicates, no SKU, zero price, Default Title
 *  5. scanAltTextCoverage         — no images, missing alt, generic alt
 *  6. scanIdentifiersAndGtin      — missing GTIN, invalid GTIN format, valid GTINs
 *  7. scanAgentsMd                — missing, default template, customized
 *  8. runProductScanners          — scoring, aggregation, agentsMd integration
 *  9. runBatchProductScanners     — batch convenience wrapper
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  scanTitleClarity,
  scanDescriptionCompleteness,
  scanCategoryAndAttributes,
  scanVariantConsistency,
  scanAltTextCoverage,
  scanIdentifiersAndGtin,
  scanAgentsMd,
  runProductScanners,
  runBatchProductScanners,
  type AgentsMdInput,
} from "../engine/checks/index.js";
import type { EngineProduct } from "../engine/data/product.js";

// ============================================================================
// Helpers: Minimal valid EngineProduct fixtures
// ============================================================================

/** Build a fully "perfect" product with no readiness gaps. */
function perfectProduct(overrides: Partial<EngineProduct> = {}): EngineProduct {
  return {
    id: "gid://shopify/Product/100",
    handle: "atosa-reach-in-refrigerator",
    title: "Atosa MBF8003GR 27-Inch Glass Door Reach-In Refrigerator, 115V, cULus",
    descriptionHtml:
      "<p>Commercial reach-in refrigerator with 23.0 cu ft capacity. " +
      "Operates at 115V / 60Hz / 1ph. Refrigerant R-290. Width: 27 in, Depth: 32 in, Height: 84 in. " +
      "NSF certified, cULus listed. Stainless steel interior and exterior.</p>",
    productType: "Commercial Refrigeration > Reach-In Refrigerators",
    vendor: "Atosa",
    attributes: {
      voltage: "115",
      electrical_phase: "1",
      btu_per_hour: "0", // cooling unit has no BTU output, but key is present
      refrigerant: "R-290",
      width_in: "27",
      depth_in: "32",
      height_in: "84",
      certifications: "NSF,cULus",
    },
    images: [
      {
        url: "https://cdn.shopify.com/s/files/1/refrigerator-front.jpg",
        altText: "Atosa MBF8003GR 27-inch glass door reach-in refrigerator, front view, NSF label visible",
      },
      {
        url: "https://cdn.shopify.com/s/files/1/refrigerator-side.jpg",
        altText: "Atosa MBF8003GR refrigerator, right-side view showing compressor access panel",
      },
    ],
    variants: [
      {
        id: "gid://shopify/ProductVariant/200",
        title: "Standard 27\"",
        sku: "MBF8003GR",
        barcode: "012345678905",
        price: "1299.00",
        inventoryQuantity: 5,
      },
    ],
    status: "ACTIVE",
    updatedAt: "2026-11-01T00:00:00Z",
    source: "graphql",
    ...overrides,
  };
}

/** Build a product with every field missing to make all scanners fire. */
function bareBonesProduct(): EngineProduct {
  return {
    id: "gid://shopify/Product/999",
    handle: "bare-bones",
    title: "X",                   // too short
    descriptionHtml: null,        // missing
    productType: null,            // missing
    vendor: null,                 // missing
    attributes: {},               // no vertical attrs
    images: [],                   // no images
    variants: [
      {
        id: "gid://shopify/ProductVariant/999",
        title: "Default Title",
        sku: null,                // no SKU
        barcode: null,            // no GTIN
        price: null,              // no price
        inventoryQuantity: null,
      },
    ],
    status: "DRAFT",
    updatedAt: null,
    source: "public_storefront",
  };
}

// ============================================================================
// 1. Title Clarity Scanner
// ============================================================================

test("scanTitleClarity: no findings on a well-structured title", () => {
  const p = perfectProduct();
  const findings = scanTitleClarity(p);
  assert.equal(findings.length, 0, `Expected no findings, got: ${JSON.stringify(findings)}`);
});

test("scanTitleClarity: critical finding for completely missing title", () => {
  // EngineProduct schema guarantees title is a non-null string, but scanners
  // must still handle empty/whitespace gracefully.
  const p = perfectProduct({ title: "" });
  const findings = scanTitleClarity(p);
  assert.ok(findings.length > 0, "Expected at least one finding for empty title");
  const critical = findings.filter((f) => f.severity === "critical");
  assert.ok(critical.length > 0, "Expected a critical finding for empty title");
  assert.equal(critical[0].field, "title");
});

test("scanTitleClarity: warning for a 1-word title", () => {
  const p = perfectProduct({ title: "Refrigerator" });
  const findings = scanTitleClarity(p);
  const warnings = findings.filter(
    (f) => f.severity === "warning" && f.category === "title_clarity",
  );
  assert.ok(warnings.length > 0, "Expected warning for single-word title");
  assert.ok(warnings[0].label.includes("short"), "Warning label should mention 'short'");
});

test("scanTitleClarity: warning for a title exceeding 255 characters", () => {
  const longTitle = "Commercial Refrigerator ".repeat(12).trim(); // > 255 chars
  const p = perfectProduct({ title: longTitle });
  const findings = scanTitleClarity(p);
  const longFindings = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("long"),
  );
  assert.ok(longFindings.length > 0, "Expected warning for overly long title");
});

test("scanTitleClarity: warning for a bare model-number title", () => {
  const p = perfectProduct({ title: "ATFS-40-NG" });
  const findings = scanTitleClarity(p);
  const modelNumFindings = findings.filter(
    (f) => f.label.toLowerCase().includes("model number"),
  );
  assert.ok(modelNumFindings.length > 0, "Expected model-number warning");
});

test("scanTitleClarity: warning for keyword stuffing", () => {
  const p = perfectProduct({
    title: "Refrigerator Commercial Refrigerator Best Refrigerator 2026",
  });
  const findings = scanTitleClarity(p);
  const stuffing = findings.filter((f) => f.label.toLowerCase().includes("stuffing"));
  assert.ok(stuffing.length > 0, "Expected keyword stuffing warning");
  assert.ok(stuffing[0].label.toLowerCase().includes("refrigerator"), "Should name the stuffed word");
});

// ============================================================================
// 2. Description Completeness Scanner
// ============================================================================

test("scanDescriptionCompleteness: no findings on a full rich description", () => {
  const p = perfectProduct();
  const findings = scanDescriptionCompleteness(p);
  assert.equal(findings.length, 0, `Expected no findings, got: ${JSON.stringify(findings)}`);
});

test("scanDescriptionCompleteness: critical finding for null description", () => {
  const p = perfectProduct({ descriptionHtml: null });
  const findings = scanDescriptionCompleteness(p);
  const critical = findings.filter((f) => f.severity === "critical");
  assert.ok(critical.length > 0, "Expected critical for null description");
  assert.equal(critical[0].field, "descriptionHtml");
});

test("scanDescriptionCompleteness: critical finding for whitespace-only description", () => {
  const p = perfectProduct({ descriptionHtml: "   <p>  </p>  " });
  const findings = scanDescriptionCompleteness(p);
  // After stripHtmlToText this becomes empty / near-empty → critical
  const hasCritical = findings.some((f) => f.severity === "critical");
  assert.ok(hasCritical, "Whitespace-only HTML should be treated as critically thin");
});

test("scanDescriptionCompleteness: warning for a short 50-char description", () => {
  const p = perfectProduct({ descriptionHtml: "<p>Short description here.</p>" });
  const findings = scanDescriptionCompleteness(p);
  const shortFindings = findings.filter(
    (f) => f.severity === "warning" && f.category === "description_completeness",
  );
  assert.ok(shortFindings.length > 0, "Expected warning for short description");
});

test("scanDescriptionCompleteness: warning for description without spec tokens", () => {
  const p = perfectProduct({
    descriptionHtml:
      "<p>This is a great product that everyone loves. It is very durable and high quality. " +
      "Perfect for all your commercial kitchen needs.</p>",
  });
  const findings = scanDescriptionCompleteness(p);
  const specFindings = findings.filter(
    (f) => f.label.toLowerCase().includes("spec"),
  );
  assert.ok(specFindings.length > 0, "Expected warning for description lacking unit-based specs");
});

test("scanDescriptionCompleteness: no spec-token warning when description has voltage", () => {
  const p = perfectProduct({
    descriptionHtml:
      "<p>This commercial reach-in refrigerator operates at 115V single-phase. " +
      "Width: 27 in, Depth: 32 in, Height: 84 in. NSF certified.</p>",
  });
  const findings = scanDescriptionCompleteness(p);
  const specFindings = findings.filter(
    (f) => f.label.toLowerCase().includes("spec"),
  );
  assert.equal(specFindings.length, 0, "Should not flag a description that contains unit specs");
});

// ============================================================================
// 3. Category & Vertical Attributes Scanner
// ============================================================================

test("scanCategoryAndAttributes: no findings on a fully populated product", () => {
  const p = perfectProduct();
  const findings = scanCategoryAndAttributes(p);
  // All required attributes are present → no warning or critical
  // (info findings for absent-but-not-required attributes are fine here, but
  //  all 8 required attrs ARE present in perfectProduct, so there should be zero info findings too)
  const critical = findings.filter((f) => f.severity === "critical");
  const warnings = findings.filter((f) => f.severity === "warning");
  assert.equal(critical.length, 0, "No critical findings expected");
  assert.equal(warnings.length, 0, "No warning findings expected");
});

test("scanCategoryAndAttributes: warning for missing productType", () => {
  const p = perfectProduct({ productType: null });
  const findings = scanCategoryAndAttributes(p);
  const noCategory = findings.filter(
    (f) => f.severity === "warning" && f.field === "productType",
  );
  assert.ok(noCategory.length > 0, "Expected warning for missing productType");
});

test("scanCategoryAndAttributes: warning for missing vendor", () => {
  const p = perfectProduct({ vendor: null });
  const findings = scanCategoryAndAttributes(p);
  const noVendor = findings.filter(
    (f) => f.severity === "warning" && f.field === "vendor",
  );
  assert.ok(noVendor.length > 0, "Expected warning for missing vendor");
});

test("scanCategoryAndAttributes: warning when fewer than 2 required attrs are present", () => {
  const p = perfectProduct({ attributes: {} }); // empty attributes
  const findings = scanCategoryAndAttributes(p);
  const fewAttrs = findings.filter(
    (f) => f.severity === "warning" && f.field === "attributes",
  );
  assert.ok(fewAttrs.length > 0, "Expected warning for missing vertical attributes");
});

test("scanCategoryAndAttributes: info findings for each missing required attribute", () => {
  const p = perfectProduct({ attributes: {} }); // all missing
  const findings = scanCategoryAndAttributes(p);
  const infoFindings = findings.filter((f) => f.severity === "info");
  // 8 required attributes → 8 info findings
  assert.ok(
    infoFindings.length >= 8,
    `Expected at least 8 info findings for missing required attrs, got ${infoFindings.length}`,
  );
});

// ============================================================================
// 4. Variant Consistency Scanner
// ============================================================================

test("scanVariantConsistency: no findings on a valid single-variant product", () => {
  const p = perfectProduct();
  // Perfect product's single variant is "Default Title" but it has proper SKU and price
  const findings = scanVariantConsistency(p);
  // The "Default Title" info finding is expected — only that
  const nonInfo = findings.filter((f) => f.severity !== "info");
  assert.equal(nonInfo.length, 0, "Expected no warning/critical findings for valid variant");
});

test("scanVariantConsistency: critical for duplicate variant titles", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "gid://shopify/ProductVariant/1",
        title: "Natural Gas",
        sku: "FRY-NG",
        barcode: "012345678905",
        price: "2495.00",
        inventoryQuantity: 2,
      },
      {
        id: "gid://shopify/ProductVariant/2",
        title: "Natural Gas", // duplicate!
        sku: "FRY-NG-2",
        barcode: "012345678912",
        price: "2495.00",
        inventoryQuantity: 1,
      },
    ],
  });
  const findings = scanVariantConsistency(p);
  const duplicates = findings.filter(
    (f) => f.severity === "critical" && f.label.toLowerCase().includes("duplicate"),
  );
  assert.ok(duplicates.length > 0, "Expected critical finding for duplicate variant title");
});

test("scanVariantConsistency: warning for variant with no SKU", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "115V",
        sku: null, // missing SKU
        barcode: "012345678905",
        price: "1299.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanVariantConsistency(p);
  const noSku = findings.filter(
    (f) => f.severity === "warning" && f.field === "sku",
  );
  assert.ok(noSku.length > 0, "Expected warning for variant with no SKU");
});

test("scanVariantConsistency: warning for variant with zero price", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "012345678905",
        price: "0.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanVariantConsistency(p);
  const noPrice = findings.filter(
    (f) => f.severity === "warning" && f.field === "price",
  );
  assert.ok(noPrice.length > 0, "Expected warning for zero-dollar price");
});

test("scanVariantConsistency: warning for null price", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "012345678905",
        price: null,
        inventoryQuantity: null,
      },
    ],
  });
  const findings = scanVariantConsistency(p);
  const noPrice = findings.filter(
    (f) => f.severity === "warning" && f.field === "price",
  );
  assert.ok(noPrice.length > 0, "Expected warning for null price");
});

test("scanVariantConsistency: info finding for single Default Title variant", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "gid://shopify/ProductVariant/200",
        title: "Default Title",
        sku: "MBF8003GR",
        barcode: "012345678905",
        price: "1299.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanVariantConsistency(p);
  const infoDefaultTitle = findings.filter(
    (f) => f.severity === "info" && f.label.toLowerCase().includes("default title"),
  );
  assert.ok(infoDefaultTitle.length > 0, "Expected info finding for 'Default Title' variant");
});

// ============================================================================
// 5. Alt Text Coverage Scanner
// ============================================================================

test("scanAltTextCoverage: no findings when all images have descriptive alt text", () => {
  const p = perfectProduct();
  const findings = scanAltTextCoverage(p);
  assert.equal(findings.length, 0, `Expected no findings, got: ${JSON.stringify(findings)}`);
});

test("scanAltTextCoverage: warning for product with no images", () => {
  const p = perfectProduct({ images: [] });
  const findings = scanAltTextCoverage(p);
  assert.ok(findings.length > 0, "Expected warning for no images");
  assert.equal(findings[0].severity, "warning");
  assert.ok(findings[0].label.toLowerCase().includes("no images"));
});

test("scanAltTextCoverage: warning for images with null alt text", () => {
  const p = perfectProduct({
    images: [
      { url: "https://cdn.shopify.com/img1.jpg", altText: null },
      { url: "https://cdn.shopify.com/img2.jpg", altText: null },
    ],
  });
  const findings = scanAltTextCoverage(p);
  const missingAlt = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("missing alt"),
  );
  assert.ok(missingAlt.length > 0, "Expected warning for images without alt text");
  assert.ok(missingAlt[0].label.includes("2"), "Should report count of images missing alt");
});

test("scanAltTextCoverage: warning for images with empty string alt text", () => {
  const p = perfectProduct({
    images: [
      { url: "https://cdn.shopify.com/img1.jpg", altText: "" },
    ],
  });
  const findings = scanAltTextCoverage(p);
  const missingAlt = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("missing alt"),
  );
  assert.ok(missingAlt.length > 0, "Empty string alt text should be treated as missing");
});

test("scanAltTextCoverage: info finding for single-word generic alt text", () => {
  const p = perfectProduct({
    images: [
      { url: "https://cdn.shopify.com/img1.jpg", altText: "product" },
    ],
  });
  const findings = scanAltTextCoverage(p);
  const genericAlt = findings.filter(
    (f) => f.severity === "info" && f.label.toLowerCase().includes("generic"),
  );
  assert.ok(genericAlt.length > 0, "Expected info finding for generic single-word alt text");
});

test("scanAltTextCoverage: mixed — 1 missing alt and 1 valid alt", () => {
  const p = perfectProduct({
    images: [
      { url: "https://cdn.shopify.com/img1.jpg", altText: null },
      {
        url: "https://cdn.shopify.com/img2.jpg",
        altText: "Atosa reach-in refrigerator front view with NSF label",
      },
    ],
  });
  const findings = scanAltTextCoverage(p);
  const missingAlt = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("missing alt"),
  );
  assert.ok(missingAlt.length > 0, "Expected warning for the 1 image missing alt text");
  assert.ok(missingAlt[0].label.includes("1"), "Should say 1 image is missing alt text");
});

// ============================================================================
// 6. Identifiers & GTIN Scanner
// ============================================================================

test("scanIdentifiersAndGtin: no findings for valid GTIN-12 (UPC-A) barcode", () => {
  const p = perfectProduct(); // barcode "012345678905" is 12 digits
  const findings = scanIdentifiersAndGtin(p);
  assert.equal(findings.length, 0, `Expected no findings, got: ${JSON.stringify(findings)}`);
});

test("scanIdentifiersAndGtin: no findings for valid GTIN-13 (EAN-13) barcode", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "5901234123457", // 13 digits
        price: "99.00",
        inventoryQuantity: 10,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  assert.equal(findings.length, 0, "Expected no findings for valid EAN-13");
});

test("scanIdentifiersAndGtin: no findings for valid GTIN-14 barcode", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "00012345678905", // 14 digits
        price: "99.00",
        inventoryQuantity: 10,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  assert.equal(findings.length, 0, "Expected no findings for valid GTIN-14");
});

test("scanIdentifiersAndGtin: no findings for valid GTIN-8 barcode", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "96385074", // 8 digits
        price: "99.00",
        inventoryQuantity: 10,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  assert.equal(findings.length, 0, "Expected no findings for valid GTIN-8");
});

test("scanIdentifiersAndGtin: critical for missing barcode", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "gid://shopify/ProductVariant/200",
        title: "Default Title",
        sku: "MBF8003GR",
        barcode: null,
        price: "1299.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  const critical = findings.filter((f) => f.severity === "critical");
  assert.ok(critical.length > 0, "Expected critical for missing GTIN");
  assert.equal(critical[0].field, "barcode");
});

test("scanIdentifiersAndGtin: critical for each variant missing GTIN in a multi-variant product", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Natural Gas",
        sku: "FRY-NG",
        barcode: null, // missing
        price: "2495.00",
        inventoryQuantity: 2,
      },
      {
        id: "v2",
        title: "Liquid Propane",
        sku: "FRY-LP",
        barcode: null, // missing
        price: "2495.00",
        inventoryQuantity: 1,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  const critical = findings.filter((f) => f.severity === "critical");
  assert.equal(critical.length, 2, "Expected one critical finding per variant with missing GTIN");
});

test("scanIdentifiersAndGtin: warning for non-standard barcode format", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "BARCODE-ABC-123", // non-numeric / wrong format
        price: "99.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  const warnings = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("gtin"),
  );
  assert.ok(warnings.length > 0, "Expected warning for non-standard barcode format");
});

test("scanIdentifiersAndGtin: warning for 11-digit barcode (not a valid GTIN length)", () => {
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "01234567890", // 11 digits — not a valid GTIN length
        price: "99.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  const warnings = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("gtin"),
  );
  assert.ok(warnings.length > 0, "Expected warning for 11-digit barcode");
});

test("scanIdentifiersAndGtin: preserves leading zeros (does not coerce to number)", () => {
  // barcode "012345678905" has a leading zero — must remain valid after string checks
  const p = perfectProduct({
    variants: [
      {
        id: "v1",
        title: "Default Title",
        sku: "SKU-001",
        barcode: "012345678905", // leading zero — 12 digits, valid UPC-A
        price: "99.00",
        inventoryQuantity: 5,
      },
    ],
  });
  const findings = scanIdentifiersAndGtin(p);
  assert.equal(
    findings.length,
    0,
    "Leading-zero barcode '012345678905' is a valid GTIN-12 and should produce no findings",
  );
});

// ============================================================================
// 7. agents.md Scanner
// ============================================================================

test("scanAgentsMd: no findings for a customized agents.md", () => {
  const input: AgentsMdInput = {
    present: true,
    isDefaultTemplate: false,
    content:
      "# Our Store\nWe sell commercial kitchen equipment.\nReturn window: 30 days.\nShipping: US only.",
  };
  const findings = scanAgentsMd(input);
  assert.equal(findings.length, 0, "No findings expected for a customized agents.md");
});

test("scanAgentsMd: warning for missing agents.md (present: false)", () => {
  const input: AgentsMdInput = { present: false, isDefaultTemplate: false, content: null };
  const findings = scanAgentsMd(input);
  assert.ok(findings.length > 0, "Expected warning for missing agents.md");
  assert.equal(findings[0].severity, "warning");
  assert.ok(findings[0].label.toLowerCase().includes("missing"));
});

test("scanAgentsMd: warning when isDefaultTemplate is true", () => {
  const input: AgentsMdInput = {
    present: true,
    isDefaultTemplate: true,
    content: "Some generic store template text without specific store info.",
  };
  const findings = scanAgentsMd(input);
  const templateFindings = findings.filter(
    (f) => f.severity === "warning" && f.label.toLowerCase().includes("default template"),
  );
  assert.ok(templateFindings.length > 0, "Expected warning for default template agents.md");
});

test("scanAgentsMd: warning detected via content fingerprint even if isDefaultTemplate is false", () => {
  const input: AgentsMdInput = {
    present: true,
    isDefaultTemplate: false, // incorrectly flagged as not default
    content: "This is a default Shopify agents.md file. Please update [Store Name] below.",
  };
  const findings = scanAgentsMd(input);
  const templateFindings = findings.filter(
    (f) => f.severity === "warning",
  );
  assert.ok(
    templateFindings.length > 0,
    "Content fingerprint should catch default template even if isDefaultTemplate=false",
  );
});

test("scanAgentsMd: warning detected via [Store Name] placeholder", () => {
  const input: AgentsMdInput = {
    present: true,
    isDefaultTemplate: false,
    content: "Welcome to [Store Name]. We sell great products. [Add your return policy here].",
  };
  const findings = scanAgentsMd(input);
  assert.ok(findings.length > 0, "Expected warning for [Store Name] placeholder content");
});

// ============================================================================
// 8. runProductScanners — Scoring & Aggregation
// ============================================================================

test("runProductScanners: perfect product scores 100", () => {
  const p = perfectProduct();
  p.variants[0].title = "115V configuration";
  const result = runProductScanners(p);
  assert.equal(result.readinessScore, 100, "Perfect product should score 100");
  assert.equal(result.criticalCount, 0);
  assert.equal(result.warningCount, 0);
  assert.equal(result.infoCount, 0);
  assert.equal(result.productId, p.id);
  assert.equal(result.productTitle, p.title);
});

test("runProductScanners: scores floor at 0 for a bare-bones product", () => {
  const p = bareBonesProduct();
  const result = runProductScanners(p);
  assert.equal(result.readinessScore, 0, "Score must not go below 0");
  assert.ok(result.criticalCount > 0, "Bare-bones product must have critical findings");
  assert.ok(result.warningCount > 0, "Bare-bones product must have warning findings");
});

test("runProductScanners: score decreases proportionally with findings", () => {
  const noCategory = perfectProduct({ productType: null });
  const result = runProductScanners(noCategory);
  // One "warning" for missing productType → 7 point deduction → score = 93
  // Also has "info" Default Title finding from variant scanner → 2 more deducted → 91
  assert.ok(result.readinessScore < 100, "Score should decrease when findings are present");
  assert.ok(result.warningCount >= 1, "Should have at least one warning");
});

test("runProductScanners: agentsMd findings are included when provided", () => {
  const p = perfectProduct();
  const agentsMdInput: AgentsMdInput = {
    present: false,
    isDefaultTemplate: false,
    content: null,
  };
  const withoutAgentsMd = runProductScanners(p);
  const withAgentsMd = runProductScanners(p, agentsMdInput);

  assert.ok(
    withAgentsMd.warningCount > withoutAgentsMd.warningCount,
    "Including agentsMdInput should increase warning count",
  );
  assert.ok(
    withAgentsMd.readinessScore < withoutAgentsMd.readinessScore,
    "Including agentsMd finding should reduce score",
  );
});

test("runProductScanners: findings array is sorted — criticals before warnings before infos", () => {
  const p = bareBonesProduct();
  const result = runProductScanners(p);

  const severityOrder: Record<string, number> = { critical: 0, warning: 1, info: 2 };
  for (let i = 1; i < result.findings.length; i++) {
    const prev = severityOrder[result.findings[i - 1].severity];
    const curr = severityOrder[result.findings[i].severity];
    assert.ok(prev <= curr, `Findings should be ordered critical→warning→info at index ${i}`);
  }
});

test("runProductScanners: productId and productTitle are correctly propagated", () => {
  const p = perfectProduct({
    id: "gid://shopify/Product/42",
    title: "Test Propagation Product",
  });
  const result = runProductScanners(p);
  assert.equal(result.productId, "gid://shopify/Product/42");
  assert.equal(result.productTitle, "Test Propagation Product");
});

// ============================================================================
// 9. runBatchProductScanners — Batch Wrapper
// ============================================================================

test("runBatchProductScanners: returns one result per product", () => {
  const products = [perfectProduct(), bareBonesProduct()];
  const results = runBatchProductScanners(products);
  assert.equal(results.length, 2, "Should return one result per input product");
  assert.equal(results[0].productId, products[0].id);
  assert.equal(results[1].productId, products[1].id);
});

test("runBatchProductScanners: empty array returns empty results", () => {
  const results = runBatchProductScanners([]);
  assert.equal(results.length, 0);
});

test("runBatchProductScanners: agentsMd findings are applied to all products in batch", () => {
  const products = [perfectProduct(), bareBonesProduct()];
  const agentsMdInput: AgentsMdInput = {
    present: false,
    isDefaultTemplate: false,
    content: null,
  };
  const results = runBatchProductScanners(products, agentsMdInput);
  for (const result of results) {
    const hasAgentsMdFinding = result.findings.some(
      (f) => f.category === "agents_md",
    );
    assert.ok(hasAgentsMdFinding, `Product ${result.productId} should have agents.md finding`);
  }
});

test("runBatchProductScanners: products are processed independently (no cross-contamination)", () => {
  const p1 = perfectProduct({ id: "gid://shopify/Product/1", title: "Product One" });
  const p2 = perfectProduct({ id: "gid://shopify/Product/2", title: "Product Two", productType: null });
  const results = runBatchProductScanners([p1, p2]);

  const r1 = results.find((r) => r.productId === "gid://shopify/Product/1")!;
  const r2 = results.find((r) => r.productId === "gid://shopify/Product/2")!;

  assert.ok(r1, "Result for product 1 should exist");
  assert.ok(r2, "Result for product 2 should exist");

  const r1CategoryWarnings = r1.findings.filter(
    (f) => f.severity === "warning" && f.field === "productType",
  );
  const r2CategoryWarnings = r2.findings.filter(
    (f) => f.severity === "warning" && f.field === "productType",
  );

  assert.equal(r1CategoryWarnings.length, 0, "Product 1 (with category) should not have category warning");
  assert.ok(r2CategoryWarnings.length > 0, "Product 2 (missing category) should have category warning");
});
