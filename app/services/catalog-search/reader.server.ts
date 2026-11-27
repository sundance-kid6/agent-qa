import db from "../../db.server";
import {
  readCatalog,
  productSchema,
  type CatalogReader,
} from "../catalog.server";
import { CATALOG_COVERAGE_TRIGGER } from "../catalog-coverage/contract";
import { searchProductIds, typesenseConfigured } from "./typesense.server";
import { z } from "zod";
const clean = (value: string | null) => (value ?? "").trim().slice(0, 120);
async function readySearchIndex(shop: string) {
  const [settings, run] = await Promise.all([
    db.qASettings.findUnique({
      where: { shop },
      select: { installed: true, catalogChangedAt: true },
    }),
    db.qARun.findFirst({
      where: { shop, trigger: CATALOG_COVERAGE_TRIGGER, status: "complete" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        finishedAt: true,
        summaryJson: true,
      },
    }),
  ]);
  if (settings?.installed === false)
    throw new Error("Reopen the installed app first.");
  let indexed = false;
  try {
    indexed = JSON.parse(run?.summaryJson ?? "{}").typesenseIndexed === true;
  } catch {}
  const changed =
    !!settings?.catalogChangedAt &&
    !!run &&
    settings.catalogChangedAt > run.createdAt;
  return { run, indexed, changed };
}
export async function readSearchableCatalog(
  admin: CatalogReader,
  shop: string,
  params: URLSearchParams,
  size = 25,
  includeFacets = true,
) {
  let notice = "Live Shopify search. Typesense search is waiting for setup.";
  if (typesenseConfigured()) {
    const { run, indexed, changed } = await readySearchIndex(shop);
    notice = changed
      ? "Catalog changed. Using live Shopify search until you refresh the search index."
      : "Run a whole-catalog check to prepare Typesense search.";
    if (
      run &&
      indexed &&
      !changed &&
      (!params.get("after") || params.get("after")!.startsWith("ts:"))
    ) {
      try {
        const found = await searchProductIds(shop, run.id, params, size);
        const response = await admin.graphql(
          `#graphql
 query TypesenseProductDetails { shop { currencyCode } ${includeFacets ? "productTypes(first:100){edges{node}pageInfo{hasNextPage}} productVendors(first:100){edges{node}pageInfo{hasNextPage}}" : ""}
 nodes(ids:${JSON.stringify(found.ids)}){...on Product{id title handle status vendor productType category{id} featuredImage{url altText} variants(first:10){nodes{id title sku price}pageInfo{hasNextPage}}}} }`,
          { variables: { first: size, after: null, query: null } },
        );
        const raw: any = await response.json();
        if (
          !response.ok ||
          raw.errors?.length ||
          !Array.isArray(raw.data?.nodes)
        )
          throw Error();
        const schema = z.array(productSchema.nullable());
        const products = schema.parse(raw.data.nodes);
        const byId = new Map(
          products.filter((p) => p !== null).map((p) => [p!.id, p!]),
        );
        const nodes = found.ids.flatMap((id) => {
          const p = byId.get(id);
          if (!p) return [];
          if (
            clean(params.get("vendor")) &&
            p.vendor.toLowerCase() !== clean(params.get("vendor")).toLowerCase()
          )
            return [];
          if (
            clean(params.get("category")) &&
            p.productType.toLowerCase() !==
              clean(params.get("category")).toLowerCase()
          )
            return [];
          if (
            clean(params.get("categoryId")) &&
            p.category?.id?.replace("gid://shopify/TaxonomyCategory/", "") !==
              clean(params.get("categoryId"))
          )
            return [];
          return [p];
        });
        return {
          nodes,
          pageInfo: {
            hasNextPage: found.hasNextPage,
            endCursor: found.endCursor,
          },
          search: clean(params.get("q")),
          vendor: clean(params.get("vendor")),
          category: clean(params.get("category")),
          currency:
            typeof raw.data.shop?.currencyCode === "string"
              ? raw.data.shop.currencyCode
              : null,
          categories: z
            .array(z.string())
            .parse(
              (raw.data.productTypes?.edges ?? []).map((e: any) => e.node),
            ),
          vendors: z
            .array(z.string())
            .parse(
              (raw.data.productVendors?.edges ?? []).map((e: any) => e.node),
            ),
          moreCategories: !!raw.data.productTypes?.pageInfo.hasNextPage,
          moreVendors: !!raw.data.productVendors?.pageInfo.hasNextPage,
          searchProvider: "typesense" as const,
          searchNotice: `Typesense search · Current product details from Shopify. Index checked ${run.finishedAt?.toISOString().slice(0, 10) ?? ""}.`,
        };
      } catch {
        notice =
          "Typesense search is temporarily unavailable. Showing live Shopify search.";
      }
    }
  }
  const fallback = new URLSearchParams(params);
  if (fallback.get("after")?.startsWith("ts:")) fallback.delete("after");
  return {
    ...(await readCatalog(admin, fallback, size, includeFacets)),
    searchProvider: "shopify" as const,
    searchNotice: notice,
  };
}

export async function readSearchSuggestions(
  admin: CatalogReader,
  shop: string,
  params: URLSearchParams,
) {
  if (typesenseConfigured()) {
    const { run, indexed, changed } = await readySearchIndex(shop);
    if (run && indexed && !changed) {
      try {
        return (await searchProductIds(shop, run.id, params, 8)).suggestions;
      } catch {}
    }
  }
  const catalog = await readCatalog(admin, params, 8, false);
  return catalog.nodes.map(({ id, title, vendor }) => ({ id, title, vendor }));
}
