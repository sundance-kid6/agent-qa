import { z } from "zod";
import type { SourceProduct } from "./engine";
export interface ReviewReader {
  graphql(
    query: string,
    options: { variables: Record<string, unknown>; tries?: number },
  ): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}
const meta = z.object({ value: z.string(), type: z.string() }).nullable();
const metadata = z.object({ voltage: meta, phase: meta, btu: meta });
const product = metadata.extend({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  updatedAt: z.string(),
  variants: z.object({
    nodes: z.array(
      metadata.extend({
        id: z.string(),
        title: z.string(),
        selectedOptions: z.array(
          z.object({ name: z.string(), value: z.string() }),
        ),
      }),
    ),
    pageInfo: z.object({ hasNextPage: z.boolean() }),
  }),
});
const metaQuery = `voltage:metafield(namespace:"agent_ready",key:"voltage"){value type} phase:metafield(namespace:"agent_ready",key:"electrical_phase"){value type} btu:metafield(namespace:"agent_ready",key:"btu_per_hour"){value type}`;
const productQuery = `id title description updatedAt ${metaQuery} variants(first:10){nodes{id title selectedOptions{name value} ${metaQuery}} pageInfo{hasNextPage}}`;
export async function readSuggestionSources(
  admin: ReviewReader,
  shop: string,
  ids?: string[],
) {
  if (ids && (!ids.length || ids.length > 50))
    throw new Error("Select between 1 and 50 products.");
  const response = await admin.graphql(
    ids
      ? `query ReviewProducts($ids:[ID!]!){shop{myshopifyDomain} nodes(ids:$ids){... on Product{${productQuery}}}}`
      : `query ReviewFirstProducts($first:Int!){shop{myshopifyDomain} products(first:$first,sortKey:UPDATED_AT,reverse:true){nodes{${productQuery}} pageInfo{hasNextPage}}}`,
    { variables: ids ? { ids } : { first: 50 } },
  );
  if (!response.ok)
    throw new Error("Shopify could not read suggestion sources.");
  const raw = await response.json();
  if (
    raw &&
    typeof raw === "object" &&
    "errors" in raw &&
    Array.isArray(raw.errors) &&
    raw.errors.length
  )
    throw new Error("Shopify returned incomplete sources.");
  const schema = z.object({
    data: z.object({
      shop: z.object({ myshopifyDomain: z.string() }),
      products: z
        .object({
          nodes: z.array(product).max(50),
          pageInfo: z.object({ hasNextPage: z.boolean() }),
        })
        .optional(),
      nodes: z.array(product.nullable()).max(50).optional(),
    }),
    extensions: z.object({ cost: z.unknown().optional() }).optional(),
  });
  const body = schema.parse(raw);
  if (body.data.shop.myshopifyDomain !== shop)
    throw new Error("Source belongs to a different store.");
  const nodes = ids ? body.data.nodes : body.data.products?.nodes;
  if (
    !nodes ||
    nodes.some((p) => p === null) ||
    (ids && nodes.length !== ids.length)
  )
    throw new Error("A selected product was removed or is unavailable.");
  const products: SourceProduct[] = nodes
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      updatedAt: p.updatedAt,
      metafields: { voltage: p.voltage, phase: p.phase, btu: p.btu },
      variants: p.variants.nodes.map((v) => ({
        id: v.id,
        title: v.title,
        selectedOptions: v.selectedOptions,
        metafields: { voltage: v.voltage, phase: v.phase, btu: v.btu },
      })),
      moreVariants: p.variants.pageInfo.hasNextPage,
    }));
  if (
    ids &&
    (new Set(products.map((p) => p.id)).size !== new Set(ids).size ||
      products.some((p) => !ids.includes(p.id)))
  )
    throw new Error("Unexpected product returned.");
  return {
    products,
    moreProducts: body.data.products?.pageInfo.hasNextPage ?? false,
    budget: body.extensions?.cost ?? null,
  };
}
