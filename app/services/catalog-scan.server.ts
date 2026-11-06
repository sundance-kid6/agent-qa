import { z } from "zod";
const productSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  vendor: z.string(),
  category: z.object({ name: z.string() }).nullable(),
  variants: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        sku: z.string().nullable(),
        barcode: z.string().nullable(),
      }),
    ),
    pageInfo: z.object({ hasNextPage: z.boolean() }),
  }),
});
const budgetSchema = z.object({
  requestedQueryCost: z.number().nullable().optional(),
  actualQueryCost: z.number().nullable().optional(),
  throttleStatus: z.object({
    maximumAvailable: z.number(),
    currentlyAvailable: z.number(),
    restoreRate: z.number(),
  }),
});
const responseSchema = z.object({
  data: z.object({
    shop: z.object({ myshopifyDomain: z.string() }),
    products: z.object({
      nodes: z.array(productSchema).max(50),
      pageInfo: z.object({
        hasNextPage: z.boolean(),
        endCursor: z.string().nullable(),
      }),
    }),
  }),
  extensions: z.object({ cost: budgetSchema.optional() }).optional(),
});
type Product = z.infer<typeof productSchema>;
type Field =
  "title" | "description" | "vendor" | "category" | "sku" | "barcode";
export type CoverageCheck = {
  field: Field;
  status: "present" | "missing" | "unverified";
};
export function assessProduct(product: Product) {
  const present = (value: string | null | undefined) => Boolean(value?.trim());
  const checks: CoverageCheck[] = (
    ["title", "description", "vendor"] as const
  ).map((field) => ({
    field,
    status: present(product[field]) ? "present" : "missing",
  }));
  checks.push({
    field: "category",
    status: present(product.category?.name) ? "present" : "missing",
  });
  for (const field of ["sku", "barcode"] as const) {
    const missing =
      !product.variants.nodes.length ||
      product.variants.nodes.some((v) => !present(v[field]));
    checks.push({
      field,
      status: missing
        ? "missing"
        : product.variants.pageInfo.hasNextPage
          ? "unverified"
          : "present",
    });
  }
  return {
    productId: product.id,
    title: product.title,
    coveragePercent: Math.round(
      (checks.filter((c) => c.status === "present").length / checks.length) *
        100,
    ),
    checks,
    issues: checks
      .filter((c) => c.status !== "present")
      .map((c) => ({
        field: c.field,
        status: c.status,
        recommendation:
          c.status === "missing"
            ? `Review and supply the ${c.field} from an authoritative source.`
            : "Check remaining variants before assessing this field.",
      })),
  };
}
export interface ScanReader {
  graphql(
    query: string,
    options: { variables: { first: number } },
  ): Promise<{ ok: boolean; json(): Promise<unknown> }>;
}
export async function scanCatalog(admin: ScanReader, shop: string) {
  const started = Date.now();
  const response = await admin.graphql(
    `#graphql
 query FirstCatalogCoverage($first:Int!){
  shop{myshopifyDomain}
  products(first:$first,sortKey:UPDATED_AT,reverse:true){
   nodes{id title description vendor category{name} variants(first:10){nodes{id sku barcode} pageInfo{hasNextPage}}}
   pageInfo{hasNextPage endCursor}
  }
 }`,
    { variables: { first: 50 } },
  );
  if (!response.ok)
    throw new Error(
      "Shopify could not complete the catalog check. Please retry.",
    );
  const raw = await response.json();
  if (
    raw &&
    typeof raw === "object" &&
    "errors" in raw &&
    Array.isArray(raw.errors) &&
    raw.errors.length
  )
    throw new Error(
      "Shopify returned an incomplete catalog response. Please retry.",
    );
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      "The catalog response was incomplete. No assessment was saved.",
    );
  const { data, extensions } = parsed.data;
  if (data.shop.myshopifyDomain !== shop)
    throw new Error("Shopify returned data for a different store.");
  const products = data.products.nodes.map(assessProduct);
  const checks = products.flatMap((p) => p.checks);
  return {
    schemaVersion: "catalog-coverage-v1" as const,
    shop,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    selection: "Most recently updated products",
    products,
    moreProducts: data.products.pageInfo.hasNextPage,
    nextCursor: data.products.pageInfo.endCursor,
    coveragePercent: checks.length
      ? Math.round(
          (checks.filter((c) => c.status === "present").length /
            checks.length) *
            100,
        )
      : null,
    topIssues: products
      .flatMap((p) =>
        p.issues.map((issue) => ({
          ...issue,
          productId: p.productId,
          title: p.title,
        })),
      )
      .slice(0, 10),
    budget: extensions?.cost ?? null,
  };
}

export type CatalogCoverageReport = Awaited<ReturnType<typeof scanCatalog>>;
