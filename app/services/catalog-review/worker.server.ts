import db from "../../db.server";
import { billingState } from "../qa/billing.server";
import { claimRun, ownsRun } from "../qa/store.server";
import type { TruthAdmin } from "../returns-truth.server";
import { prepareReview } from "./store.server";

export async function executeCatalogReview(
  id: string,
  shop: string,
  adminFor: (shop: string) => Promise<TruthAdmin>,
) {
  const token = await claimRun(id);
  if (!token) return;
  const owned = { id, shop, status: "running", leaseToken: token };
  try {
    if (!(await ownsRun(id, shop, token))) return;
    const admin = await adminFor(shop);
    if (!(await billingState(admin)).allowed) throw new Error("Billing gate");
    const data = await prepareReview(shop, admin, "engine");
    await db.$transaction(async (tx) => {
      const finished = await tx.qARun.updateMany({
        where: { ...owned, leaseUntil: { gt: new Date() } },
        data: {
          status: "complete",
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
            drafts: data.proposals.create.length,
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
            "Catalog scan failed. Check the store connection and queue a new scan.",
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
