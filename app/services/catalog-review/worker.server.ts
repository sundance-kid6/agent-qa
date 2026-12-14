import db, { documentTransactionOptions } from "../../db.server";
import { billingState } from "../qa/billing.server";
import { claimRun, LEASE_MS, ownsRun } from "../qa/store.server";
import type { TruthAdmin } from "../returns-truth.server";
import { prepareReviewFromSources } from "./store.server";
import { ENGINE_SCAN_LIMIT, readSuggestionSources } from "./reader.server";
import {
  CATALOG_BATCH_LIMIT,
  CATALOG_REVIEW_MAX_SAVED_SOURCES,
  CATALOG_REVIEW_MAX_SAVED_UNRESOLVED,
  CATALOG_REVIEW_TRIGGER,
  catalogPauseRequested,
  parseCatalogReviewMode,
  type CatalogReviewMode,
} from "./contract";
import type { SourceProduct } from "./engine";
import { catalogAiProvider, verifyAiDrafts } from "./ai-drafts.server";

type CatalogAiSummary = {
  attempted: number;
  completed: number;
  supportedDrafts: number;
  estimatedCostUsd: number;
  failed: boolean;
  overBudget: boolean;
};

type CatalogCheckpoint = {
  mode?: CatalogReviewMode;
  reviewId?: string | null;
  batchesCompleted?: number;
  totalProductsScanned?: number;
  totalDrafts?: number;
  totalUnresolved?: number;
  ai?: CatalogAiSummary;
  products: SourceProduct[];
  after: string | null;
  moreProducts: boolean;
  budget: unknown;
};

function emptyCheckpoint(mode: CatalogReviewMode): CatalogCheckpoint {
  return {
    mode,
    reviewId: null,
    batchesCompleted: 0,
    totalProductsScanned: 0,
    totalDrafts: 0,
    totalUnresolved: 0,
    products: [],
    after: null,
    moreProducts: true,
    budget: null,
  };
}

function nextBatchDelayMs(budget: unknown): number {
  if (!budget || typeof budget !== "object") return 0;
  const throttle = (budget as { throttleStatus?: unknown }).throttleStatus;
  if (!throttle || typeof throttle !== "object") return 0;
  const { currentlyAvailable, restoreRate } = throttle as {
    currentlyAvailable?: unknown;
    restoreRate?: unknown;
  };
  if (
    typeof currentlyAvailable === "number" &&
    typeof restoreRate === "number" &&
    restoreRate > 0 &&
    currentlyAvailable < 500
  ) {
    return Math.max(
      1000,
      Math.ceil(((500 - currentlyAvailable) / restoreRate) * 1000),
    );
  }
  return 0;
}

export async function pauseCatalogReview(
  shop: string,
  runId: string,
): Promise<{ paused: boolean }> {
  return db.$transaction(async (tx) => {
    const run = await tx.qARun.findFirst({
      where: {
        id: runId,
        shop,
        trigger: CATALOG_REVIEW_TRIGGER,
        status: { in: ["queued", "running"] },
      },
    });
    if (!run) return { paused: false };
    const mode = parseCatalogReviewMode(run.requestJson);
    // A running batch keeps its lease until its requests and results are saved.
    // Revoking it here would lose usage and replay paid AI calls on resume.
    if (run.status === "running") {
      const changed = await tx.qARun.updateMany({
        where: { id: runId, shop, status: "running", leaseToken: run.leaseToken },
        data: { requestJson: JSON.stringify({ mode, pauseRequested: true }) },
      });
      return { paused: changed.count > 0 };
    }
    const changed = await tx.qARun.updateMany({
      where: {
        id: runId,
        shop,
        trigger: CATALOG_REVIEW_TRIGGER,
        status: "queued",
      },
      data: {
        status: "paused",
        error:
          "Scan paused by merchant. Resume from saved progress whenever you are ready.",
        finishedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
        notBefore: null,
        ...(run.discoveryJson
          ? {}
          : { discoveryJson: JSON.stringify(emptyCheckpoint(mode)) }),
      },
    });
    if (changed.count) {
      await tx.qASettings.updateMany({
        where: { shop, activeRunId: runId },
        data: { activeRunId: null },
      });
    }
    return { paused: changed.count > 0 };
  }, documentTransactionOptions);
}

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
    const mode = parseCatalogReviewMode(run.requestJson);
    const checkpoint: CatalogCheckpoint = run.discoveryJson
      ? (JSON.parse(run.discoveryJson) as CatalogCheckpoint)
      : emptyCheckpoint(mode);
    checkpoint.mode = checkpoint.mode ?? mode;
    const seen = new Set(checkpoint.products.map((product) => product.id));
    while (
      checkpoint.moreProducts &&
      checkpoint.products.length < CATALOG_BATCH_LIMIT
    ) {
      if (!(await ownsRun(id, shop, token))) return;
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
      const scannedSoFar =
        (checkpoint.totalProductsScanned ?? 0) + checkpoint.products.length;
      const saved = await db.qARun.updateMany({
        where: { ...owned, leaseUntil: { gt: now } },
        data: {
          discoveryJson: JSON.stringify(checkpoint),
          summaryJson: JSON.stringify({
            mode: checkpoint.mode,
            ...(checkpoint.reviewId ? { reviewId: checkpoint.reviewId } : {}),
            productsScanned: scannedSoFar,
            batchesCompleted: checkpoint.batchesCompleted ?? 0,
            drafts: checkpoint.totalDrafts ?? 0,
            unresolved: checkpoint.totalUnresolved ?? 0,
            moreProducts: checkpoint.moreProducts,
            ...(checkpoint.ai ? { ai: checkpoint.ai } : {}),
          }),
          leaseUntil: new Date(+now + LEASE_MS),
        },
      });
      if (!saved.count) return;
    }
    if (!(await ownsRun(id, shop, token))) return;
    let cumulativeAi: CatalogAiSummary | undefined = checkpoint.ai
      ? { ...checkpoint.ai }
      : undefined;
    let batchAiQuotes: ReadonlyMap<string, string> | undefined;
    if (provider && !(cumulativeAi?.failed || cumulativeAi?.overBudget)) {
      const batchAi = await verifyAiDrafts(
        checkpoint.products,
        provider,
        () => ownsRun(id, shop, token),
      );
      batchAiQuotes = batchAi.quotesByTarget;
      cumulativeAi = {
        attempted: (cumulativeAi?.attempted ?? 0) + batchAi.attempted,
        completed: (cumulativeAi?.completed ?? 0) + batchAi.completed,
        supportedDrafts:
          (cumulativeAi?.supportedDrafts ?? 0) + batchAi.quotesByTarget.size,
        estimatedCostUsd: Number(
          ((cumulativeAi?.estimatedCostUsd ?? 0) + batchAi.estimatedCostUsd).toFixed(
            6,
          ),
        ),
        failed: Boolean(cumulativeAi?.failed || batchAi.failed),
        overBudget: Boolean(cumulativeAi?.overBudget || batchAi.overBudget),
      };
    }
    if (!(await ownsRun(id, shop, token))) return;
    const data = prepareReviewFromSources(
      shop,
      checkpoint,
      "engine",
      batchAiQuotes,
    );
    const isComplete =
      checkpoint.mode === "first_50" || !checkpoint.moreProducts;
    const batchesCompleted = (checkpoint.batchesCompleted ?? 0) + 1;
    const totalProductsScanned =
      (checkpoint.totalProductsScanned ?? 0) + checkpoint.products.length;
    const batchUnresolved = JSON.parse(data.unresolvedJson) as unknown[];
    data.unresolvedJson = JSON.stringify(batchUnresolved.slice(0, CATALOG_REVIEW_MAX_SAVED_UNRESOLVED));
    const totalUnresolved =
      (checkpoint.totalUnresolved ?? 0) + batchUnresolved.length;
    for (let attempt = 0; ; attempt++) {
      try {
        await db.$transaction(async (tx) => {
          const settings = await tx.qASettings.findUnique({ where: { shop } });
          if (!settings?.installed || settings.activeRunId !== id) return;
          const stillOwned = await tx.qARun.findFirst({
            where: { ...owned, leaseUntil: { gt: new Date() } },
            select: { id: true, requestJson: true },
          });
          if (!stillOwned) return;
          const pauseRequested = catalogPauseRequested(stillOwned.requestJson);

          let reviewId: string;
          let totalDrafts: number;
          if (!checkpoint.reviewId) {
            const review = await tx.catalogReviewRun.create({ data });
            reviewId = review.id;
            totalDrafts = data.proposals.create.length;
          } else {
            const existingReview = await tx.catalogReviewRun.findFirst({
              where: { id: checkpoint.reviewId, shop },
            });
            if (!existingReview) {
              const review = await tx.catalogReviewRun.create({ data });
              reviewId = review.id;
              totalDrafts = data.proposals.create.length;
            } else {
              reviewId = existingReview.id;
              let addedDrafts = 0;
              if (data.proposals.create.length) {
                const existingKeys = new Set(
                  (
                    await tx.catalogProposal.findMany({
                      where: {
                        runId: reviewId,
                        targetKey: {
                          in: data.proposals.create.map((p) => p.targetKey),
                        },
                      },
                      select: { targetKey: true },
                    })
                  ).map((row) => row.targetKey),
                );
                const fresh = data.proposals.create.filter(
                  (p) => !existingKeys.has(p.targetKey),
                );
                if (fresh.length) {
                  await tx.catalogProposal.createMany({
                    data: fresh.map((p) => ({ ...p, runId: reviewId })),
                  });
                  addedDrafts = fresh.length;
                }
              }
              const savedSources = JSON.parse(
                existingReview.sourcesJson,
              ) as SourceProduct[];
              const savedUnresolved = JSON.parse(
                existingReview.unresolvedJson,
              ) as unknown[];
              const nextSources =
                savedSources.length < CATALOG_REVIEW_MAX_SAVED_SOURCES
                  ? [
                      ...savedSources,
                      ...checkpoint.products.slice(
                        0,
                        CATALOG_REVIEW_MAX_SAVED_SOURCES - savedSources.length,
                      ),
                    ]
                  : savedSources;
              const nextUnresolved =
                savedUnresolved.length < CATALOG_REVIEW_MAX_SAVED_UNRESOLVED
                  ? [
                      ...savedUnresolved,
                      ...batchUnresolved.slice(
                        0,
                        CATALOG_REVIEW_MAX_SAVED_UNRESOLVED - savedUnresolved.length,
                      ),
                    ]
                  : savedUnresolved;
              await tx.catalogReviewRun.update({
                where: { id: reviewId },
                data: {
                  moreProducts: checkpoint.moreProducts,
                  budgetJson: data.budgetJson,
                  ...(nextSources.length !== savedSources.length
                    ? { sourcesJson: JSON.stringify(nextSources) }
                    : {}),
                  ...(nextUnresolved.length !== savedUnresolved.length
                    ? { unresolvedJson: JSON.stringify(nextUnresolved) }
                    : {}),
                },
              });
              totalDrafts = (checkpoint.totalDrafts ?? 0) + addedDrafts;
            }
          }

          const nextSummary = {
            reviewId,
            mode: checkpoint.mode,
            productsScanned: totalProductsScanned,
            batchesCompleted,
            drafts: totalDrafts,
            unresolved: totalUnresolved,
            moreProducts: checkpoint.moreProducts,
            ...(cumulativeAi && { ai: cumulativeAi }),
          };

          if (isComplete) {
            const finished = await tx.qARun.updateMany({
              where: { ...owned, leaseUntil: { gt: new Date() } },
              data: {
                status: "complete",
                discoveryJson: null,
                summaryJson: JSON.stringify(nextSummary),
                finishedAt: new Date(),
                leaseToken: null,
                leaseUntil: null,
                notBefore: null,
              },
            });
            if (!finished.count) return;
            const released = await tx.qASettings.updateMany({
              where: { shop, installed: true, activeRunId: id },
              data: { activeRunId: null },
            });
            if (!released.count) throw new Error("Scan lost its active slot.");
          } else {
            const delay = nextBatchDelayMs(checkpoint.budget);
            const nextCheckpoint: CatalogCheckpoint = {
              mode: checkpoint.mode,
              reviewId,
              batchesCompleted,
              totalProductsScanned,
              totalDrafts,
              totalUnresolved,
              ...(cumulativeAi && { ai: cumulativeAi }),
              products: [],
              after: checkpoint.after,
              moreProducts: true,
              budget: checkpoint.budget,
            };
            await tx.qARun.updateMany({
              where: { ...owned, leaseUntil: { gt: new Date() } },
              data: {
                status: pauseRequested ? "paused" : "queued",
                discoveryJson: JSON.stringify(nextCheckpoint),
                summaryJson: JSON.stringify(nextSummary),
                notBefore: !pauseRequested && delay > 0 ? new Date(Date.now() + delay) : null,
                finishedAt: pauseRequested ? new Date() : null,
                error: pauseRequested ? "Scan paused after saving the current batch." : null,
                leaseToken: null,
                leaseUntil: null,
              },
            });
            if (pauseRequested) {
              await tx.qASettings.updateMany({
                where: { shop, activeRunId: id },
                data: { activeRunId: null },
              });
            }
          }
        }, documentTransactionOptions);
        break;
      } catch (error) {
        // MongoDB can abort this commit when Pause races with the batch save.
        // Retry only the transaction, never the already completed provider calls.
        if (attempt >= 2 || !error || typeof error !== "object" ||
            !("code" in error) || error.code !== "P2034") throw error;
      }
    }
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
    }, documentTransactionOptions);
  }
}
