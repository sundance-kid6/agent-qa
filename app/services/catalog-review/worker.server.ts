import db from "../../db.server";
import { billingState } from "../qa/billing.server";
import { claimRun, LEASE_MS, ownsRun } from "../qa/store.server";
import type { TruthAdmin } from "../returns-truth.server";
import { prepareReviewFromSources } from "./store.server";
import { ENGINE_SCAN_LIMIT, readSuggestionSources } from "./reader.server";
import { CATALOG_BATCH_LIMIT } from "./contract";
import type { SourceProduct } from "./engine";
import { catalogAiProvider, verifyAiDrafts } from "./ai-drafts.server";

type CatalogCheckpoint = {
  products: SourceProduct[];
  after: string | null;
  moreProducts: boolean;
  budget: unknown;
};

export async function executeCatalogReview(
  id: string,
  shop: string,
  adminFor: (shop: string) => Promise<TruthAdmin>,
  provider = catalogAiProvider(shop),
) {
  const token = await claimRun(id);
  if (!token) return;
  const owned = { id, shop, status: "running", leaseToken: token };
  try {
    if (!(await ownsRun(id, shop, token))) return;
    const admin = await adminFor(shop);
    if (!(await billingState(admin)).allowed) throw new Error("Billing gate");
    const run = await db.qARun.findUniqueOrThrow({ where: { id } });
    const checkpoint: CatalogCheckpoint = run.discoveryJson
      ? JSON.parse(run.discoveryJson)
      : { products: [], after: null, moreProducts: true, budget: null };
    const seen = new Set(checkpoint.products.map((product) => product.id));
    while (
      checkpoint.moreProducts &&
      checkpoint.products.length < CATALOG_BATCH_LIMIT
    ) {
      const page = await readSuggestionSources(admin, shop, undefined, true, {
        after: checkpoint.after,
        size: Math.min(
          ENGINE_SCAN_LIMIT,
          CATALOG_BATCH_LIMIT - checkpoint.products.length,
        ),
      });
      if (
        page.moreProducts &&
        (!page.products.length ||
          !page.endCursor ||
          page.endCursor === checkpoint.after)
      )
        throw new Error("Shopify did not advance the catalog cursor.");
      for (const product of page.products) {
        if (seen.has(product.id))
          throw new Error("Shopify returned a repeated product.");
        seen.add(product.id);
      }
      if (
        checkpoint.products.length + page.products.length >
        CATALOG_BATCH_LIMIT
      )
        throw new Error("Shopify exceeded the catalog scan limit.");
      checkpoint.products.push(...page.products);
      checkpoint.after = page.endCursor;
      checkpoint.moreProducts = page.moreProducts;
      checkpoint.budget = page.budget;
      const now = new Date();
      const saved = await db.qARun.updateMany({
        where: { ...owned, leaseUntil: { gt: now } },
        data: {
          discoveryJson: JSON.stringify(checkpoint),
          summaryJson: JSON.stringify({
            productsScanned: checkpoint.products.length,
          }),
          leaseUntil: new Date(+now + LEASE_MS),
        },
      });
      if (!saved.count) return;
    }
    const ai = provider
      ? await verifyAiDrafts(checkpoint.products, provider, () => ownsRun(id, shop, token))
      : undefined;
    const data = prepareReviewFromSources(shop, checkpoint, "engine", ai?.quotesByTarget);
    await db.$transaction(async (tx) => {
      const finished = await tx.qARun.updateMany({
        where: { ...owned, leaseUntil: { gt: new Date() } },
        data: {
          status: "complete",
          discoveryJson: null,
          finishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (!finished.count) return;
      const released = await tx.qASettings.updateMany({
        where: { shop, installed: true, activeRunId: id },
        data: { activeRunId: null },
      });
      if (!released.count) throw new Error("Scan lost its active slot.");
      const review = await tx.catalogReviewRun.create({ data });
      await tx.qARun.update({
        where: { id },
        data: {
          summaryJson: JSON.stringify({
            reviewId: review.id,
            productsScanned: checkpoint.products.length,
            drafts: data.proposals.create.length,
            ...(ai && {
              ai: {
                attempted: ai.attempted,
                completed: ai.completed,
                supportedDrafts: ai.quotesByTarget.size,
                estimatedCostUsd: ai.estimatedCostUsd,
                failed: ai.failed,
                overBudget: ai.overBudget,
              },
            }),
          }),
        },
      });
    });
  } catch {
    await db.$transaction(async (tx) => {
      const failed = await tx.qARun.updateMany({
        where: owned,
        data: {
          status: "error",
          error:
            "Catalog scan failed. Check the store connection before resuming or starting a new scan.",
          finishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (failed.count)
        await tx.qASettings.updateMany({
          where: { shop, activeRunId: id },
          data: { activeRunId: null },
        });
    });
  }
}
