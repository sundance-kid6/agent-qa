/**
 * tests/vertical-schema.test.ts
 *
 * Unit tests for:
 *  1. Vertical Attribute Schema (Commercial Foodservice Prep & Refrigeration Equipment)
 *  2. Shopify Metafield Definition generator
 *  3. Unified Suggestion / Fix Contract (namespace: "core" vs "agent_ready", impact, confidence)
 *  4. TargetKey compatibility with Dev 2's CatalogProposal database schema
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  VERTICAL_ID,
  VERTICAL_NAME,
  FOODSERVICE_ATTRIBUTES,
  VerticalAttributeSchema,
  generateMetafieldDefinitions,
  UnifiedSuggestionSchema,
  buildTargetKey,
  formatCoreSuggestion,
  formatMetafieldSuggestion,
} from "../engine/data/index.js";

// ---------------------------------------------------------------------------
// 1. Vertical Attribute Schema Tests
// ---------------------------------------------------------------------------

test("Vertical Schema: vertical constants are correctly defined", () => {
  assert.equal(VERTICAL_ID, "commercial-foodservice-refrigeration");
  assert.ok(VERTICAL_NAME.includes("Commercial Foodservice"));
});

test("Vertical Schema: all foodservice attributes adhere to VerticalAttributeSchema", () => {
  const keys = Object.keys(FOODSERVICE_ATTRIBUTES);
  assert.ok(keys.length >= 15, `Expected at least 15 attributes, found ${keys.length}`);

  for (const [key, attr] of Object.entries(FOODSERVICE_ATTRIBUTES)) {
    const parsed = VerticalAttributeSchema.safeParse(attr);
    assert.equal(
      parsed.success,
      true,
      `Attribute ${key} failed schema validation: ${parsed.error?.message}`,
    );
    assert.equal(attr.namespace, "agent_ready");
    assert.equal(attr.key, key);
    assert.ok(attr.label.length > 0);
    assert.ok(attr.description.length > 0);
  }
});

test("Vertical Schema: mandatory AI discovery attributes are flagged", () => {
  const required = Object.values(FOODSERVICE_ATTRIBUTES).filter(
    (a) => a.requiredForAiReadiness,
  );
  const requiredKeys = required.map((a) => a.key);

  assert.ok(requiredKeys.includes("voltage"), "Voltage must be required for AI readiness");
  assert.ok(requiredKeys.includes("electrical_phase"), "Phase must be required for AI readiness");
  assert.ok(requiredKeys.includes("btu_per_hour"), "BTU must be required for AI readiness");
  assert.ok(requiredKeys.includes("refrigerant"), "Refrigerant must be required for AI readiness");
  assert.ok(requiredKeys.includes("width_in"), "Width must be required for AI readiness");
  assert.ok(requiredKeys.includes("certifications"), "Certifications must be required for AI readiness");
});

// ---------------------------------------------------------------------------
// 2. Shopify Metafield Definition Generator Tests
// ---------------------------------------------------------------------------

test("Metafield Definitions: generates valid Shopify inputs for all attributes", () => {
  const definitions = generateMetafieldDefinitions("PRODUCT");
  assert.equal(definitions.length, Object.keys(FOODSERVICE_ATTRIBUTES).length);

  for (const def of definitions) {
    assert.equal(def.namespace, "agent_ready");
    assert.equal(def.ownerType, "PRODUCT");
    assert.equal(def.pin, true, "Metafields must be pinned in Admin UI");
    assert.ok(def.name.length > 0);
    assert.ok(def.description.length > 0);
    assert.ok(
      [
        "number_decimal",
        "number_integer",
        "single_line_text_field",
        "list.single_line_text_field",
      ].includes(def.type),
      `Unexpected type ${def.type}`,
    );
  }
});

// ---------------------------------------------------------------------------
// 3. Unified Suggestion Contract Tests
// ---------------------------------------------------------------------------

test("Unified Suggestion: validates a core field proposal (title rewrite)", () => {
  const suggestion = formatCoreSuggestion({
    productId: "gid://shopify/Product/123",
    productTitle: "Fryer 16",
    field: "title",
    expectedBefore: "Fryer 16",
    proposedValue: "Atosa ATFS-40-NG 16-Inch Floor Fryer, 40 lb Oil Capacity",
    quote: "ATFS-40-NG 16-inch floor fryer 40 lb",
    snapshotHash: "abcdef123456",
    reason: "Structured GEO title including brand, model, and primary capacity.",
    impact: "high",
    confidence: 0.95,
  });

  const parsed = UnifiedSuggestionSchema.safeParse(suggestion);
  assert.equal(parsed.success, true);
  assert.equal(suggestion.namespace, "core");
  assert.equal(suggestion.field, "title");
  assert.equal(suggestion.impact, "high");
  assert.equal(suggestion.confidence, 0.95);
  assert.equal(suggestion.variantId, null);
});

test("Unified Suggestion: validates a variant-level core proposal (GTIN/barcode)", () => {
  const suggestion = formatCoreSuggestion({
    productId: "gid://shopify/Product/123",
    productTitle: "Commercial Range",
    variantId: "gid://shopify/ProductVariant/456",
    variantTitle: "Natural Gas",
    field: "barcode",
    expectedBefore: null,
    proposedValue: "012345678905",
    quote: "UPC: 012345678905",
    snapshotHash: "abcdef123456",
    reason: "Missing GTIN barcode recovered from manufacturer specification sheet.",
    impact: "high",
    confidence: 1.0,
  });

  const parsed = UnifiedSuggestionSchema.safeParse(suggestion);
  assert.equal(parsed.success, true);
  assert.equal(suggestion.namespace, "core");
  assert.equal(suggestion.field, "barcode");
  assert.equal(suggestion.variantId, "gid://shopify/ProductVariant/456");
  assert.equal(suggestion.variantTitle, "Natural Gas");
});

test("Unified Suggestion: validates vertical metafield proposal (voltage)", () => {
  const suggestion = formatMetafieldSuggestion({
    productId: "gid://shopify/Product/123",
    productTitle: "Reach-in Refrigerator",
    attributeKey: "voltage",
    expectedBefore: null,
    proposedValue: "115",
    quote: "Voltage: 115V / 60Hz / 1ph",
    snapshotHash: "abcdef123456",
    reason: "Extracted electrical hookup voltage from product description.",
  });

  const parsed = UnifiedSuggestionSchema.safeParse(suggestion);
  assert.equal(parsed.success, true);
  assert.equal(suggestion.namespace, "agent_ready");
  assert.equal(suggestion.key, "voltage");
  assert.equal(suggestion.type, "number_decimal");
  assert.equal(suggestion.impact, "high", "Mandatory attribute defaults to high impact");
  assert.equal(suggestion.confidence, 1.0);
});

test("Unified Suggestion: rejects invalid confidence score outside [0, 1]", () => {
  assert.throws(() => {
    formatCoreSuggestion({
      productId: "p1",
      productTitle: "Test",
      field: "title",
      expectedBefore: "Old",
      proposedValue: "New",
      quote: "quote",
      snapshotHash: "hash",
      reason: "reason",
      confidence: 1.5, // Invalid > 1.0
    });
  });

  assert.throws(() => {
    formatCoreSuggestion({
      productId: "p1",
      productTitle: "Test",
      field: "title",
      expectedBefore: "Old",
      proposedValue: "New",
      quote: "quote",
      snapshotHash: "hash",
      reason: "reason",
      confidence: -0.1, // Invalid < 0.0
    });
  });
});

// ---------------------------------------------------------------------------
// 4. Target Key & Database Serialization Parity
// ---------------------------------------------------------------------------

test("TargetKey: generates exact key matching Dev 2 database indexing formula", () => {
  // Product-level
  const productTarget = buildTargetKey({
    productId: "gid://shopify/Product/100",
    variantId: null,
    field: "title",
  });
  assert.equal(productTarget, "gid://shopify/Product/100/product/title");

  // Variant-level
  const variantTarget = buildTargetKey({
    productId: "gid://shopify/Product/100",
    variantId: "gid://shopify/ProductVariant/200",
    field: "barcode",
  });
  assert.equal(
    variantTarget,
    "gid://shopify/Product/100/gid://shopify/ProductVariant/200/barcode",
  );
});

test("TargetKey: serialized proposal matches Dev 2's proposalJson requirements", () => {
  const suggestion = formatMetafieldSuggestion({
    productId: "gid://shopify/Product/100",
    productTitle: "Commercial Fryer",
    attributeKey: "btu_per_hour",
    expectedBefore: null,
    proposedValue: "30000",
    quote: "Heat output: 30,000 BTU/hr",
    snapshotHash: "abc",
    reason: "Extracted BTU/hr from description.",
  });

  // Must serialize cleanly into CatalogProposal.proposalJson
  const serialized = JSON.stringify(suggestion);
  const deserialized = JSON.parse(serialized);

  assert.equal(deserialized.productId, "gid://shopify/Product/100");
  assert.equal(deserialized.key, "btu_per_hour");
  assert.equal(deserialized.proposedValue, "30000");
  assert.equal(deserialized.impact, "high");
  assert.equal(deserialized.confidence, 1.0);
  assert.equal(deserialized.evidence.source, "description");
  assert.equal(deserialized.evidence.quote, "Heat output: 30,000 BTU/hr");
});
