/**
 * engine/data/graphql-adapter.ts
 *
 * Converts a Shopify Admin GraphQL product node (the richer fetch used by the
 * in-app scanner) into an EngineProduct.
 *
 * The GraphQL query that produces the input shape is defined and exported here
 * so the app route and the adapter stay in sync.
 *
 * Rules:
 *  - No Prisma or React Router imports.
 *  - Every field is mapped explicitly; unknown fields are silently ignored.
 *  - If a required field is malformed, fromGraphQL() throws a typed Error so
 *    the caller can mark the job as failed and move on.
 */

import { z } from "zod";
import {
  EngineProductSchema,
  type EngineProduct,
} from "./product.js";

// ---------------------------------------------------------------------------
// GraphQL query (export so the app route can send exactly this)
// ---------------------------------------------------------------------------
export const PRODUCT_READINESS_QUERY = `#graphql
  query EngineProductReadiness($id: ID!) {
    product(id: $id) {
      id
      handle
      title
      descriptionHtml
      productType
      vendor
      status
      updatedAt
      images(first: 10) {
        nodes { url altText }
      }
      variants(first: 100) {
        nodes {
          id
          title
          sku
          barcode
          price
          inventoryQuantity
        }
      }
      metafields(first: 50, namespace: "engine") {
        nodes { key value }
      }
    }
  }
`;

/** Same query but for bulk-reading a page of products (used by the scanner). */
export const PRODUCTS_PAGE_QUERY = `#graphql
  query EngineProductsPage($first: Int!, $after: String) {
    products(first: $first, after: $after, sortKey: UPDATED_AT, reverse: true) {
      nodes {
        id
        handle
        title
        descriptionHtml
        productType
        vendor
        status
        updatedAt
        images(first: 10) { nodes { url altText } }
        variants(first: 100) {
          nodes { id title sku barcode price inventoryQuantity }
        }
        metafields(first: 50, namespace: "engine") { nodes { key value } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

// ---------------------------------------------------------------------------
// Raw GraphQL shape (what Shopify actually returns)
// ---------------------------------------------------------------------------
const GqlVariantSchema = z.object({
  id: z.string(),
  title: z.string(),
  sku: z.string().nullable().default(null),
  barcode: z.string().nullable().default(null),
  price: z.string().nullable().default(null),
  inventoryQuantity: z.number().int().nullable().default(null),
});

const GqlImageSchema = z.object({
  url: z.string().url(),
  altText: z.string().nullable().default(null),
});

const GqlMetafieldSchema = z.object({
  key: z.string(),
  value: z.string(),
});

const GqlProductSchema = z.object({
  id: z.string(),
  handle: z.string(),
  title: z.string(),
  descriptionHtml: z.string().nullable().default(null),
  productType: z.string().nullable().default(null),
  vendor: z.string().nullable().default(null),
  status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]),
  updatedAt: z.string().nullable().default(null),
  images: z.object({ nodes: z.array(GqlImageSchema) }),
  variants: z.object({ nodes: z.array(GqlVariantSchema).min(1) }),
  metafields: z.object({ nodes: z.array(GqlMetafieldSchema) }).optional(),
});

export type GqlProduct = z.infer<typeof GqlProductSchema>;

// ---------------------------------------------------------------------------
// Converter
// ---------------------------------------------------------------------------

/**
 * Map a raw GraphQL product node to an EngineProduct.
 * Throws if the raw shape does not match the expected GraphQL schema.
 */
export function fromGraphQL(raw: unknown): EngineProduct {
  const parsed = GqlProductSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `GraphQL product did not match expected shape: ${parsed.error.message}`,
    );
  }
  const p = parsed.data;

  // Metafields from the "engine" namespace become free-form attributes.
  const attributes: Record<string, string> = {};
  for (const mf of p.metafields?.nodes ?? []) {
    attributes[mf.key] = mf.value;
  }

  const product = {
    id: p.id,
    handle: p.handle,
    title: p.title,
    descriptionHtml: p.descriptionHtml || null,
    productType: p.productType || null,
    vendor: p.vendor || null,
    attributes,
    images: p.images.nodes,
    variants: p.variants.nodes,
    status: p.status,
    updatedAt: p.updatedAt,
    source: "graphql" as const,
  };

  return EngineProductSchema.parse(product);
}

/**
 * Convenience wrapper: parse a full products page response and return
 * { products, pageInfo }.
 */
export function fromGraphQLPage(raw: unknown): {
  products: EngineProduct[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
} {
  const shape = z.object({
    data: z.object({
      products: z.object({
        nodes: z.array(z.unknown()),
        pageInfo: z.object({
          hasNextPage: z.boolean(),
          endCursor: z.string().nullable(),
        }),
      }),
    }),
  });
  const parsed = shape.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Products page response did not match expected shape: ${parsed.error.message}`,
    );
  }
  return {
    products: parsed.data.data.products.nodes.map(fromGraphQL),
    pageInfo: parsed.data.data.products.pageInfo,
  };
}
