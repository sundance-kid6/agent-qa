import { createHash } from "node:crypto";
import { z } from "zod";
import type { TruthAdmin } from "../returns-truth.server";
import type { ProductFact } from "./types";
export const PRODUCT_SAMPLE_QUERY = `#graphql
query AgentQAProductSample {
 shop { myshopifyDomain }
 products(first: 50, sortKey: TITLE) {
  nodes { id handle title descriptionHtml vendor productType status publishedAt
   variants(first: 10) { nodes { id sku barcode price selectedOptions { name value } } pageInfo { hasNextPage } }
   metafields(first: 5) { nodes { namespace key type value } pageInfo { hasNextPage } }
  }
  pageInfo { hasNextPage }
 }
}`;
const page = z.object({ hasNextPage: z.boolean() });
const payload = z.object({
  data: z.object({
    shop: z.object({ myshopifyDomain: z.string() }),
    products: z.object({
      pageInfo: page,
      nodes: z.array(
        z.object({
          handle: z.string(),
          title: z.string(),
          descriptionHtml: z.string(),
          vendor: z.string(),
          productType: z.string(),
          status: z.string(),
          publishedAt: z.string().nullable(),
          variants: z.object({
            nodes: z.array(
              z.object({
                sku: z.string().nullable(),
                barcode: z.string().nullable(),
                price: z.string(),
                selectedOptions: z.array(
                  z.object({ name: z.string(), value: z.string() }),
                ),
              }),
            ),
            pageInfo: page,
          }),
          metafields: z.object({
            nodes: z.array(
              z.object({
                namespace: z.string(),
                key: z.string(),
                type: z.string().optional(),
                value: z.string(),
              }),
            ),
            pageInfo: page,
          }),
        }),
      ),
    }),
  }),
  extensions: z
    .object({
      cost: z
        .object({
          requestedQueryCost: z.number().optional(),
          actualQueryCost: z.number().optional(),
          throttleStatus: z
            .object({
              currentlyAvailable: z.number(),
              restoreRate: z.number(),
              maximumAvailable: z.number(),
            })
            .optional(),
        })
        .optional(),
    })
    .optional(),
});
function dimensionText(type: string | undefined, value: string) {
  if (type !== "dimension") return value;
  try {
    const d = JSON.parse(value);
    if (
      typeof d.value === "number" &&
      Number.isFinite(d.value) &&
      typeof d.unit === "string"
    ) {
      const units: Record<string, string> = {
        mm: "mm",
        millimeters: "mm",
        cm: "cm",
        centimeters: "cm",
        m: "m",
        meters: "m",
        in: "in",
        inches: "in",
        ft: "ft",
        feet: "ft",
      };
      const unit = units[d.unit.toLowerCase()];
      if (unit) return String(d.value) + unit;
    }
  } catch {}
  return value;
}
function normalizedField(value: string) {
  const m = value.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m|in|ft)$/);
  return m ? String(Number(m[1])) + m[2] : value;
}
export async function readProductSample(admin: TruthAdmin, shop: string) {
  const response = await admin.graphql(PRODUCT_SAMPLE_QUERY);
  if (!response.ok) throw new Error("Product access could not be verified.");
  const body = await response.json();
  if (body && typeof body === "object" && "errors" in body)
    throw new Error("Product query returned errors.");
  const parsed = payload.parse(body);
  if (parsed.data.shop.myshopifyDomain !== shop)
    throw new Error("Product snapshot belongs to another store.");
  const nodes = parsed.data.products.nodes;
  // The demo compares a complete selected sample, not incomplete variant/metafield pages.
  if (
    nodes.some(
      (p) =>
        p.variants.pageInfo.hasNextPage || p.metafields.pageInfo.hasNextPage,
    )
  )
    throw new Error("Product sample is truncated; paginate before grading.");
  const products: ProductFact[] = nodes
    .filter((p) => p.status === "ACTIVE" && p.publishedAt !== null)
    .map((p) => ({
      handle: p.handle,
      title: p.title,
      descriptionHtml: p.descriptionHtml,
      vendor: p.vendor,
      productType: p.productType,
      variants: p.variants.nodes.map((v) => ({
        sku: v.sku ?? "",
        barcode: v.barcode ?? "",
        price: v.price,
        options: Object.fromEntries(
          v.selectedOptions.map((o) => [o.name, o.value]),
        ),
      })),
      metafields: Object.fromEntries(
        p.metafields.nodes.map((m) => [
          m.namespace + "." + m.key,
          dimensionText(m.type, m.value),
        ]),
      ),
    }));
  const cost = parsed.extensions?.cost ?? null;
  console.info(
    "Agent QA product read",
    JSON.stringify({
      shop,
      cost,
      productCount: products.length,
      truncated: parsed.data.products.pageInfo.hasNextPage,
    }),
  );
  return {
    shop,
    products,
    cost,
    truncated: parsed.data.products.pageInfo.hasNextPage,
    capturedAt: new Date().toISOString(),
  };
}
export function factsHash(products: ProductFact[]) {
  const stable = products
    .map((p) => ({
      ...p,
      descriptionHtml: p.descriptionHtml
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
      metafields: Object.fromEntries(
        Object.entries(p.metafields)
          .map(([k, v]) => [k, normalizedField(v)])
          .sort(([a], [b]) => a.localeCompare(b)),
      ),
      variants: p.variants
        .map((v) => ({
          ...v,
          options: Object.fromEntries(
            Object.entries(v.options).sort(([a], [b]) => a.localeCompare(b)),
          ),
        }))
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    }))
    .sort((a, b) => a.handle.localeCompare(b.handle));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}
