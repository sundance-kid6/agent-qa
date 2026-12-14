import {typesenseConfigured,ensureSearchIndex,indexRecords,importSearchRecords,TypesenseError,purgeSearchIndexes,indexName} from "../catalog-search/typesense.server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import db, { documentTransactionOptions } from "../../db.server";
import { claimRun, LEASE_MS, ownsRun } from "../qa/store.server";
import { billingState } from "../qa/billing.server";
import type { TruthAdmin } from "../returns-truth.server";
import { assessProduct, type CoverageCheck } from "../catalog-scan.server";
import { COVERAGE_PAGE_SIZE, COVERAGE_VARIANT_PAGE_SIZE } from "./contract";
const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});
const variants = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      title: z.string().default(""),
      sku: z.string().nullable(),
      barcode: z.string().nullable(),
    }),
  ),
  pageInfo,
});
const product = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  vendor: z.string(),
  productType: z.string().default(""),
  category: z
    .object({
      id: z.string().optional(),
      name: z.string(),
      fullName: z.string().optional(),
    })
    .nullable(),
  variants,
});
const budget = z.object({
  throttleStatus: z.object({
    currentlyAvailable: z.number(),
    restoreRate: z.number(),
  }),
});
const productsResponse = z.object({
  data: z.object({
    shop: z.object({ myshopifyDomain: z.string() }),
    products: z.object({
      nodes: z.array(product).max(COVERAGE_PAGE_SIZE),
      pageInfo,
    }),
  }),
  extensions: z.object({ cost: budget.optional() }).optional(),
});
const variantsResponse = z.object({
  data: z.object({
    shop: z.object({ myshopifyDomain: z.string() }),
    product: z.object({ id: z.string(), variants }),
  }),
  extensions: z.object({ cost: budget.optional() }).optional(),
});
type Pending = {
  searchProduct?: Parameters<typeof indexRecords>[0];
  categoryId: string | null;
  categoryPath: string | null;
  productId: string;
  title: string;
  checks: CoverageCheck[];
  variants: number;
  missingSku: boolean;
  missingBarcode: boolean;
  moreVariants: boolean;
  variantCursor: string | null;
};
export type CoverageCheckpoint = {
  version: 1;
  categoryMetadataComplete?: boolean;
  typesense?: boolean;
  after: string | null;
  moreProducts: boolean;
  pending: Pending[];
  productsScanned: number;
  variantsScanned: number;
  presentChecks: number;
  totalChecks: number;
};
export const emptyCoverage = (): CoverageCheckpoint => ({
  version: 1,
  categoryMetadataComplete: true,
  after: null,
  moreProducts: true,
  pending: [],
  productsScanned: 0,
  variantsScanned: 0,
  presentChecks: 0,
  totalChecks: 0,
});
function initial(p: z.infer<typeof product>): Pending {
  if (
    p.variants.pageInfo.hasNextPage &&
    (!p.variants.nodes.length || !p.variants.pageInfo.endCursor)
  )
    throw Error("Incomplete variant page");
  if (
    new Set(p.variants.nodes.map((v) => v.id)).size !== p.variants.nodes.length
  )
    throw Error("Repeated variants");
  return {
    searchProduct: {id:p.id,title:p.title,vendor:p.vendor,productType:p.productType,category:p.category},
    productId: p.id,
    categoryId: p.category?.id ?? null,
    categoryPath: p.category?.fullName ?? p.category?.name ?? null,
    title: p.title,
    checks: assessProduct(p).checks.slice(0, 4),
    variants: p.variants.nodes.length,
    missingSku:
      !p.variants.nodes.length || p.variants.nodes.some((v) => !v.sku?.trim()),
    missingBarcode:
      !p.variants.nodes.length ||
      p.variants.nodes.some((v) => !v.barcode?.trim()),
    moreVariants: p.variants.pageInfo.hasNextPage,
    variantCursor: p.variants.pageInfo.endCursor,
  };
}
class Throttled extends Error {}
async function read(response: {
  ok: boolean;
  status?: number;
  json(): Promise<unknown>;
}) {
  if (response.status === 429) throw new Throttled();
  if (!response.ok) throw Error("Shopify coverage read failed");
  const raw: any = await response.json();
  if (raw?.errors?.some((e: any) => e.extensions?.code === "THROTTLED"))
    throw new Throttled();
  if (raw?.errors?.length) throw Error("Shopify coverage read failed");
  return raw;
}
function nextDelay(cost?: z.infer<typeof budget>) {
  const t = cost?.throttleStatus;
  return t && t.restoreRate > 0
    ? Math.max(
        1000,
        Math.ceil(((500 - t.currentlyAvailable) / t.restoreRate) * 1000),
      )
    : 1000;
}
export async function executeCatalogCoverage(
  id: string,
  shop: string,
  adminFor: (shop: string) => Promise<TruthAdmin>,
) {
  const token = await claimRun(id);
  if (!token) return;
  const owned = { id, shop, status: "running", leaseToken: token };
  let checkpoint = emptyCoverage(),
    delay = 1000;
  try {
    if (!(await ownsRun(id, shop, token))) return;
    const run = await db.qARun.findUniqueOrThrow({ where: { id } });
    checkpoint = run.discoveryJson
      ? JSON.parse(run.discoveryJson)
      : emptyCoverage();
    if (!run.discoveryJson) checkpoint.typesense=typesenseConfigured();
    if (checkpoint.version !== 1) throw Error("Unknown checkpoint");
    await db.qARun.updateMany({
      where: owned,
      data: { discoveryJson: JSON.stringify(checkpoint) },
    });
    if (checkpoint.typesense) await ensureSearchIndex(shop,id);
    const admin = (await adminFor(shop)) as {
      graphql(
        query: string,
        options?: { variables: Record<string, string | number | null> },
      ): ReturnType<TruthAdmin["graphql"]>;
    };
    if (!(await billingState(admin)).allowed) throw Error("Billing gate");
    // Yield between short chunks. Other shops' policy tests must not wait for a large catalog.
    for (let step = 0; step < 20; step++) {
      if (!(await ownsRun(id, shop, token))) return;
      const writes: Prisma.QACatalogCoverageResultCreateManyInput[] = [];
      if (!checkpoint.pending.length && checkpoint.moreProducts) {
        const parsed = productsResponse.parse(
          await read(
            await admin.graphql(
              `#graphql
     query FullCatalogCoverage($first:Int!,$after:String){shop{myshopifyDomain} products(first:$first,after:$after,sortKey:ID){nodes{id title description(truncateAt:2048) vendor productType category{id name fullName} variants(first:10){nodes{id title sku barcode} pageInfo{hasNextPage endCursor}}}pageInfo{hasNextPage endCursor}}}`,
              {
                variables: {
                  first: COVERAGE_PAGE_SIZE,
                  after: checkpoint.after,
                },
              },
            ),
          ),
        );
        if (parsed.data.shop.myshopifyDomain !== shop)
          throw Error("Wrong store");
        const page = parsed.data.products;
        if (
          page.pageInfo.hasNextPage &&
          (!page.nodes.length ||
            !page.pageInfo.endCursor ||
            page.pageInfo.endCursor === checkpoint.after)
        )
          throw Error("Catalog cursor did not advance");
        if (new Set(page.nodes.map((p) => p.id)).size !== page.nodes.length)
          throw Error("Repeated products");
        const prior = await db.qACatalogCoverageResult.count({
          where: {
            shop,
            runId: id,
            productId: { in: page.nodes.map((p) => p.id) },
          },
        });
        if (prior) throw Error("Repeated catalog page");
        if(checkpoint.typesense){
          if(!(await ownsRun(id,shop,token)))return;
          await importSearchRecords(shop,id,page.nodes.flatMap(p=>indexRecords(p,p.variants.nodes,true)));
        }
        checkpoint.pending = page.nodes.map(initial);
        checkpoint.after = page.pageInfo.endCursor;
        checkpoint.moreProducts = page.pageInfo.hasNextPage;
        delay = nextDelay(parsed.extensions?.cost);
      } else if (checkpoint.pending[0]?.moreVariants) {
        const active = checkpoint.pending[0];
        const parsed = variantsResponse.parse(
          await read(
            await admin.graphql(
              `#graphql
     query CoverageVariants($id:ID!,$first:Int!,$after:String){shop{myshopifyDomain} product(id:$id){id variants(first:$first,after:$after){nodes{id title sku barcode} pageInfo{hasNextPage endCursor}}}}`,
              {
                variables: {
                  id: active.productId,
                  first: COVERAGE_VARIANT_PAGE_SIZE,
                  after: active.variantCursor,
                },
              },
            ),
          ),
        );
        if (
          parsed.data.shop.myshopifyDomain !== shop ||
          parsed.data.product.id !== active.productId
        )
          throw Error("Wrong product");
        const page = parsed.data.product.variants;
        if (new Set(page.nodes.map((v) => v.id)).size !== page.nodes.length)
          throw Error("Repeated variants");
        if (
          page.nodes.length &&
          page.pageInfo.endCursor === active.variantCursor
        )
          throw Error("Repeated variant page");
        if (
          !active.variantCursor ||
          (page.pageInfo.hasNextPage &&
            (!page.nodes.length ||
              !page.pageInfo.endCursor ||
              page.pageInfo.endCursor === active.variantCursor))
        )
          throw Error("Variant cursor did not advance");
        if(checkpoint.typesense){
          if(!active.searchProduct)throw new TypesenseError();
          if(!(await ownsRun(id,shop,token)))return;
          await importSearchRecords(shop,id,indexRecords(active.searchProduct,page.nodes));
        }
        active.variants += page.nodes.length;
        active.missingSku ||= page.nodes.some((v) => !v.sku?.trim());
        active.missingBarcode ||= page.nodes.some((v) => !v.barcode?.trim());
        active.moreVariants = page.pageInfo.hasNextPage;
        active.variantCursor = page.pageInfo.endCursor;
        delay = nextDelay(parsed.extensions?.cost);
      } else {
        // Save completed products together. Never retain every product's data in one run JSON.
        while (
          checkpoint.pending.length &&
          !checkpoint.pending[0].moreVariants
        ) {
          const active = checkpoint.pending.shift()!;
          const checks: CoverageCheck[] = [
            ...active.checks,
            { field: "sku", status: active.missingSku ? "missing" : "present" },
            {
              field: "barcode",
              status: active.missingBarcode ? "missing" : "present",
            },
          ];
          const present = checks.filter((c) => c.status === "present").length;
          const issues = checks
            .filter((c) => c.status !== "present")
            .map((c) => ({
              ...c,
              recommendation: `Review and supply the ${c.field} from an authoritative source.`,
            }));
          writes.push({
            shop,
            runId: id,
            productId: active.productId,
            title: active.title,
            categoryId: active.categoryId ?? null,
            categoryPath: active.categoryPath ?? null,
            categorySearch: active.categoryPath?.toLowerCase() ?? null,
            variants: active.variants,
            coveragePercent: Math.round((present / checks.length) * 100),
            checksJson: JSON.stringify(checks),
            issuesJson: JSON.stringify(issues),
          });
          checkpoint.productsScanned++;
          checkpoint.variantsScanned += active.variants;
          checkpoint.presentChecks += present;
          checkpoint.totalChecks += checks.length;
        }
      }
      const complete = !checkpoint.pending.length && !checkpoint.moreProducts;
      const saved = await db.$transaction(async (tx) => {
        const settings = await tx.qASettings.findUnique({ where: { shop } });
        if (!settings?.installed || settings.activeRunId !== id) return false;
        const changed = await tx.qARun.updateMany({
          where: { ...owned, leaseUntil: { gt: new Date() } },
          data: {
            discoveryJson: JSON.stringify(checkpoint),
            summaryJson: JSON.stringify({
              typesenseIndexed: checkpoint.typesense===true,
              categoryMetadataComplete:
                checkpoint.categoryMetadataComplete === true,
              productsScanned: checkpoint.productsScanned,
              variantsScanned: checkpoint.variantsScanned,
              presentChecks: checkpoint.presentChecks,
              totalChecks: checkpoint.totalChecks,
            }),
            leaseUntil: new Date(Date.now() + LEASE_MS),
            retryCount: 0,
            ...(complete
              ? {
                  status: "complete",
                  finishedAt: new Date(),
                  leaseToken: null,
                  leaseUntil: null,
                }
              : {}),
          },
        });
        if (!changed.count) return false;
        if (writes.length)
          await tx.qACatalogCoverageResult.createMany({ data: writes });
        if (complete)
          await tx.qASettings.updateMany({
            where: { shop, activeRunId: id },
            data: { activeRunId: null },
          });
        return true;
      }, documentTransactionOptions);
      if (!saved) return;
      if(complete){
        if(checkpoint.typesense){
          // Prune only this shop's older snapshots after MongoDB publishes the complete generation.
          // A failed cleanup cannot turn a completed coverage check into an error.
          const newer=await db.qARun.findMany({where:{shop,trigger:run.trigger,status:{in:['queued','running','complete']},createdAt:{gte:run.createdAt}},select:{id:true}});
          await purgeSearchIndexes(shop,newer.map(r=>indexName(shop,r.id))).catch(()=>console.error('Typesense old snapshot cleanup needs retry.'));
        }
        return;
      }
      if (delay > 1000) break;
    }
    await db.qARun.updateMany({
      where: owned,
      data: {
        status: "queued",
        notBefore: new Date(Date.now() + delay),
        leaseToken: null,
        leaseUntil: null,
      },
    });
  } catch (error) {
    // Only free, read-only Shopify requests may retry automatically. No LLM calls exist here.
    const current = await db.qARun.findFirst({ where: owned });
    if (!current) return;
    if (error instanceof Throttled && current.retryCount < 5) {
      await db.qARun.updateMany({
        where: owned,
        data: {
          status: "queued",
          notBefore: new Date(Date.now() + 5000),
          retryCount: { increment: 1 },
          leaseToken: null,
          leaseUntil: null,
        },
      });
      return;
    }
    await db.$transaction(async (tx) => {
      const changed = await tx.qARun.updateMany({
        where: owned,
        data: {
          status: "error",
          error:
            error instanceof TypesenseError ? "Catalog coverage paused while updating Typesense. Check the search service and resume from saved progress." : "Catalog coverage paused. Check Shopify access and resume from the last saved checkpoint.",
          finishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (changed.count)
        await tx.qASettings.updateMany({
          where: { shop, activeRunId: id },
          data: { activeRunId: null },
        });
    });
  }
}
