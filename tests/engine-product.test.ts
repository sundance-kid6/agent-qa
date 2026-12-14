/**
 * tests/engine-product.test.ts
 *
 * Unit tests for the dual-use EngineProduct format:
 *  - EngineProductSchema validates correctly
 *  - fromCSV() correctly maps Shopify CSV export rows
 *  - fromGraphQL() correctly maps Shopify Admin GraphQL nodes
 *  - Both adapters produce the same schema-valid shape
 *  - Edge cases: missing optional fields, extra attribute columns, multi-row products
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { fromCSV } from "../engine/data/csv-adapter.js";
import { fromGraphQL, fromGraphQLPage } from "../engine/data/graphql-adapter.js";
import { EngineProductSchema } from "../engine/data/product.js";

// ---------------------------------------------------------------------------
// Helpers: minimal valid fixtures
// ---------------------------------------------------------------------------

function minimalGqlNode(overrides: Record<string, unknown> = {}) {
  return {
    id: "gid://shopify/Product/123",
    handle: "test-product",
    title: "Test Product",
    descriptionHtml: "<p>Great product.</p>",
    productType: "Widgets",
    vendor: "Acme",
    status: "ACTIVE",
    updatedAt: "2026-11-01T00:00:00Z",
    images: { nodes: [{ url: "https://cdn.shopify.com/img.jpg", altText: "Front view" }] },
    variants: {
      nodes: [
        { id: "gid://shopify/ProductVariant/1", title: "Default Title", sku: "SKU-001", barcode: "012345678905", price: "49.99", inventoryQuantity: 10 },
      ],
    },
    metafields: { nodes: [{ key: "material", value: "Stainless Steel" }] },
    ...overrides,
  };
}

/** Minimal two-row Shopify CSV (one product, one variant). */
const MINIMAL_CSV = `Handle,Title,Body (HTML),Vendor,Product Category,Status,ID,Variant SKU,Variant Barcode,Variant Price,Variant Inventory Qty,Image Src,Image Alt Text,Option1 Value
test-fryer,ATFS-40-NG Floor Fryer,"<p>High-output gas floor fryer.</p>",Atosa USA,Commercial Kitchen > Fryers,active,9876543210,ATFS-40-NG,012345678905,2495.00,5,https://cdn.shopify.com/fryer.jpg,Front view,Default Title
`;

/** Multi-variant CSV: 1 product, 2 variants. */
const MULTI_VARIANT_CSV = `Handle,Title,Body (HTML),Vendor,Status,ID,Variant SKU,Variant Barcode,Variant Price,Variant Inventory Qty,Option1 Value,Option2 Value,Image Src,Image Alt Text
blue-shirt,Blue Cotton Shirt,"<p>Soft 100% cotton shirt.</p>",FashionCo,active,111222333,SHIRT-BLU-S,,29.99,20,Blue,Small,https://cdn.shopify.com/shirt.jpg,Blue shirt front
blue-shirt,,,,,,SHIRT-BLU-M,,29.99,15,Blue,Medium,,
`;

/** CSV with no ID column → falls back to handle-based ID. */
const NO_ID_CSV = `Handle,Title,Body (HTML),Vendor,Status,Variant SKU,Variant Price,Option1 Value,Image Src,Image Alt Text
no-id-product,Widget Without ID,"<p>A simple widget.</p>",WidgetCo,active,WGT-001,9.99,Default Title,,
`;

/** CSV with extra "attribute" columns. */
const ATTRIBUTE_CSV = `Handle,Title,Body (HTML),Vendor,Status,ID,Variant SKU,Variant Price,Option1 Value,Material,Wattage,Color
attribute-product,Smart Blender,"<p>750W blender.</p>",BlendTech,active,999888777,BLD-750,89.00,Default Title,ABS Plastic,750W,Silver
`;

// ---------------------------------------------------------------------------
// Schema tests
// ---------------------------------------------------------------------------

test("EngineProduct: schema rejects an empty variants array", () => {
  const raw = {
    id: "gid://shopify/Product/1",
    handle: "x",
    title: "X",
    descriptionHtml: null,
    productType: null,
    vendor: null,
    attributes: {},
    images: [],
    variants: [], // must have min 1
    status: "ACTIVE",
    updatedAt: null,
    source: "graphql",
  };
  const result = EngineProductSchema.safeParse(raw);
  assert.equal(result.success, false, "Schema must reject empty variants");
});

test("EngineProduct: schema accepts minimal valid product", () => {
  const raw = {
    id: "gid://shopify/Product/1",
    handle: "x",
    title: "X",
    descriptionHtml: null,
    productType: null,
    vendor: null,
    attributes: {},
    images: [],
    variants: [
      { id: "v1", title: "Default Title", sku: null, barcode: null, price: null, inventoryQuantity: null },
    ],
    status: "DRAFT" as const,
    updatedAt: null,
    source: "csv" as const,
  };
  const result = EngineProductSchema.safeParse(raw);
  assert.equal(result.success, true, "Schema must accept minimal valid product");
});

// ---------------------------------------------------------------------------
// GraphQL adapter tests
// ---------------------------------------------------------------------------

test("fromGraphQL: maps a full GraphQL node correctly", () => {
  const p = fromGraphQL(minimalGqlNode());

  assert.equal(p.id, "gid://shopify/Product/123");
  assert.equal(p.handle, "test-product");
  assert.equal(p.title, "Test Product");
  assert.equal(p.descriptionHtml, "<p>Great product.</p>");
  assert.equal(p.productType, "Widgets");
  assert.equal(p.vendor, "Acme");
  assert.equal(p.status, "ACTIVE");
  assert.equal(p.source, "graphql");
  assert.equal(p.images.length, 1);
  assert.equal(p.images[0].altText, "Front view");
  assert.equal(p.variants.length, 1);
  assert.equal(p.variants[0].barcode, "012345678905");
  assert.equal(p.attributes["material"], "Stainless Steel", "Metafield mapped to attributes");
});

test("fromGraphQL: nulls out empty optional fields", () => {
  const p = fromGraphQL(
    minimalGqlNode({
      descriptionHtml: "",
      productType: "",
      vendor: "",
      metafields: { nodes: [] },
    }),
  );
  assert.equal(p.descriptionHtml, null, "Empty description should be null");
  assert.equal(p.productType, null);
  assert.equal(p.vendor, null);
  assert.deepEqual(p.attributes, {});
});

test("fromGraphQL: throws on malformed input", () => {
  assert.throws(
    () => fromGraphQL({ id: 999 }), // id must be string
    /GraphQL product did not match expected shape/,
  );
});

test("fromGraphQLPage: extracts products and pageInfo", () => {
  const raw = {
    data: {
      products: {
        nodes: [minimalGqlNode()],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  };
  const { products, pageInfo } = fromGraphQLPage(raw);
  assert.equal(products.length, 1);
  assert.equal(pageInfo.hasNextPage, false);
  assert.equal(pageInfo.endCursor, null);
});

// ---------------------------------------------------------------------------
// CSV adapter tests
// ---------------------------------------------------------------------------

test("fromCSV: parses a minimal single-product CSV", () => {
  const products = fromCSV(MINIMAL_CSV);
  assert.equal(products.length, 1);

  const p = products[0];
  assert.equal(p.handle, "test-fryer");
  assert.equal(p.title, "ATFS-40-NG Floor Fryer");
  assert.equal(p.vendor, "Atosa USA");
  assert.equal(p.productType, "Commercial Kitchen > Fryers");
  assert.equal(p.status, "ACTIVE");
  assert.equal(p.source, "csv");
  assert.equal(p.id, "gid://shopify/Product/9876543210", "ID column maps to GID");
  assert.equal(p.variants.length, 1);
  assert.equal(p.variants[0].sku, "ATFS-40-NG");
  assert.equal(p.variants[0].barcode, "012345678905");
  assert.equal(p.variants[0].price, "2495.00");
  assert.equal(p.variants[0].inventoryQuantity, 5);
  assert.equal(p.images.length, 1);
  assert.equal(p.images[0].altText, "Front view");
});

test("fromCSV: groups multi-row product into single EngineProduct with multiple variants", () => {
  const products = fromCSV(MULTI_VARIANT_CSV);
  assert.equal(products.length, 1, "Two CSV rows with same Handle = one product");

  const p = products[0];
  assert.equal(p.variants.length, 2);
  assert.equal(p.variants[0].title, "Blue / Small");
  assert.equal(p.variants[1].title, "Blue / Medium");
  // Image should only appear once even though only the first row had Image Src
  assert.equal(p.images.length, 1);
});

test("fromCSV: falls back to handle-based ID when ID column is absent", () => {
  const products = fromCSV(NO_ID_CSV);
  assert.equal(products.length, 1);
  assert.equal(products[0].id, "csv://product/no-id-product");
});

test("fromCSV: extra columns become free-form attributes", () => {
  const products = fromCSV(ATTRIBUTE_CSV);
  assert.equal(products.length, 1);
  const { attributes } = products[0];
  assert.equal(attributes["Material"], "ABS Plastic");
  assert.equal(attributes["Wattage"], "750W");
  assert.equal(attributes["Color"], "Silver");
  // Known columns should NOT appear in attributes
  assert.ok(!("Variant Price" in attributes), "Known columns must not leak into attributes");
});

test("fromCSV: throws on empty CSV", () => {
  assert.throws(() => fromCSV(""), /no product rows/i);
});

// ---------------------------------------------------------------------------
// Cross-source parity test
// ---------------------------------------------------------------------------

test("fromCSV and fromGraphQL both produce schema-valid EngineProducts", () => {
  const csvProducts = fromCSV(MINIMAL_CSV);
  const gqlProduct = fromGraphQL(minimalGqlNode());

  for (const p of [...csvProducts, gqlProduct]) {
    const result = EngineProductSchema.safeParse(p);
    assert.equal(
      result.success,
      true,
      `EngineProduct from ${p.source} failed schema validation`,
    );
  }
});
