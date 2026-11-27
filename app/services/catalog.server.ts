import { categoryCode } from "./catalog-categories";
import { z } from "zod";

export const productSchema = z.object({
  id: z.string(), title: z.string(), handle: z.string(), status: z.string(),
  category: z.object({id:z.string()}).nullable().optional(),
  vendor: z.string().default(""), productType: z.string().default(""),
  featuredImage: z.object({ url: z.string().url(), altText: z.string().nullable() }).nullable().optional(),
  variants: z.object({
    nodes: z.array(z.object({
      id: z.string(), title: z.string(), sku: z.string().nullable(),
      price: z.string().optional(),
    })),
    pageInfo: z.object({ hasNextPage: z.boolean() }).optional(),
  }),
});
const responseSchema = z.object({
  data: z.object({
    shop: z.object({ currencyCode: z.string() }).optional(),
    productTypes: z.object({edges:z.array(z.object({node:z.string()})),pageInfo:z.object({hasNextPage:z.boolean()})}).optional(),
    productVendors: z.object({edges:z.array(z.object({node:z.string()})),pageInfo:z.object({hasNextPage:z.boolean()})}).optional(),
    products: z.object({
      nodes: z.array(productSchema),
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
    }),
  }),
});
export type CatalogProduct = z.infer<typeof productSchema>;
export interface CatalogReader {
  graphql(query: string, options: { variables: { first: number; after: string | null; query: string | null } }): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}
const clean = (value: string | null) => (value ?? "").trim().slice(0, 120);
// Treat user input as literal values, not Shopify search operators.
const quoted = (value: string) => `"${value.replace(/[\\"]/g, "\\$&")}"`;
export function catalogSearchQuery(search: string, vendor: string, category: string, categoryId = "") {
  const clauses: string[] = [];
  if (search) {
    const terms = search.split(/\s+/).filter(Boolean);
    for (const term of terms) clauses.push(`(title:${quoted(term)}* OR sku:${quoted(term)}*)`);
  }
  if (vendor) clauses.push(`vendor:${quoted(vendor)}`);
  if(categoryId){const code=categoryCode(categoryId);if(!code)throw new Error("Choose a valid Shopify category.");clauses.push(`category_id:${quoted(code)}`);}
  if (category) clauses.push(`product_type:${quoted(category)}`);
  return clauses.join(" AND ") || null;
}

export async function readCatalog(admin: CatalogReader, params: URLSearchParams, pageSize = 25, includeFacets = true) {
  const search = clean(params.get("q"));
  const vendor = clean(params.get("vendor"));
  const category = clean(params.get("category"));
  const categoryId = clean(params.get("categoryId"));
  const after = params.get("after");
  const response = await admin.graphql(`#graphql
    query Dev2Catalog($first: Int!, $after: String, $query: String) {
      shop { currencyCode }
      ${includeFacets ? 'productTypes(first: 100) { edges { node } pageInfo { hasNextPage } } productVendors(first: 100) { edges { node } pageInfo { hasNextPage } }' : ''}
      products(first: $first, after: $after, query: $query, sortKey: TITLE) {
        nodes { id title handle status vendor productType featuredImage { url altText }
          variants(first: 10) { nodes { id title sku price } pageInfo { hasNextPage } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }`, { variables: { first: Math.min(25, Math.max(1, pageSize)), after, query: catalogSearchQuery(search, vendor, category, categoryId) } });
  if (!response.ok) throw new Error("Shopify could not load the catalog. Please try again.");
  const body = await response.json();
  if (typeof body === "object" && body !== null && "errors" in body && Array.isArray(body.errors) && body.errors.length) {
    throw new Error("Shopify returned a catalog error. Please try again.");
  }
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The catalog response was incomplete. Please try again.");
  return { ...parsed.data.data.products, search, vendor, category, currency: parsed.data.data.shop?.currencyCode ?? null, categories: parsed.data.data.productTypes?.edges.map(e=>e.node) ?? [], vendors: parsed.data.data.productVendors?.edges.map(e=>e.node) ?? [], moreCategories: parsed.data.data.productTypes?.pageInfo.hasNextPage ?? false, moreVendors: parsed.data.data.productVendors?.pageInfo.hasNextPage ?? false };
}
