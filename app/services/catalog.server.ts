import { z } from "zod";

const productSchema = z.object({
  id: z.string(), title: z.string(), handle: z.string(), status: z.string(),
  variants: z.object({ nodes: z.array(z.object({ id: z.string(), title: z.string(), sku: z.string().nullable() })) }),
});
const responseSchema = z.object({
  data: z.object({ products: z.object({
    nodes: z.array(productSchema),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
  }) }),
});
export type CatalogProduct = z.infer<typeof productSchema>;
export interface CatalogReader {
  graphql(query: string, options: { variables: { first: number; after: string | null; query: string | null } }): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}

// Transport and service errors never become an apparently empty catalog.
export async function readCatalog(admin: CatalogReader, params: URLSearchParams) {
  const search = (params.get("q") ?? "").trim().slice(0, 120);
  const after = params.get("after");
  const response = await admin.graphql(`#graphql
    query Dev2Catalog($first: Int!, $after: String, $query: String) {
      products(first: $first, after: $after, query: $query, sortKey: TITLE) {
        nodes { id title handle status variants(first: 3) { nodes { id title sku } } }
        pageInfo { hasNextPage endCursor }
      }
    }`, { variables: { first: 25, after, query: search || null } });
  if (!response.ok) throw new Error("Shopify could not load the catalog. Please try again.");
  const body = await response.json();
  if (typeof body === "object" && body !== null && "errors" in body && Array.isArray(body.errors) && body.errors.length) {
    throw new Error("Shopify returned a catalog error. Please try again.");
  }
  const parsed = responseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The catalog response was incomplete. Please try again.");
  return { ...parsed.data.data.products, search };
}
