import {purgeSearchIndexes} from "../catalog-search/typesense.server";
import { CATALOG_COVERAGE_TRIGGER } from "../catalog-coverage/contract";
import { CATALOG_REVIEW_TRIGGER, parseCatalogReviewMode } from "../catalog-review/contract";
import {
  MERCHANT_QUESTION_TRIGGER,
  questionRequest,
} from "./merchant-question";
import { randomUUID } from "node:crypto";
import db from "../../db.server";
import { installedDomain } from "./client.server";
const isCatalogRun = (trigger: string) =>
  [CATALOG_REVIEW_TRIGGER, CATALOG_COVERAGE_TRIGGER].includes(trigger);
export const LEASE_MS = 10 * 60 * 1000;
export async function settingsFor(shop: string) {
  installedDomain(shop);
  return db.qASettings.upsert({
    where: { shop },
    create: { shop, activeRunId: null },
    update: {},
  });
}
export const PRODUCT_CHANGE_TOPICS = [
  "PRODUCTS_CREATE",
  "PRODUCTS_UPDATE",
  "PRODUCTS_DELETE",
] as const;
export async function recordQaChangeWebhook(
  shop: string,
  topic: string,
  now = new Date(),
) {
  if (
    PRODUCT_CHANGE_TOPICS.includes(
      topic as (typeof PRODUCT_CHANGE_TOPICS)[number],
    )
  ) {
    await db.qASettings.updateMany({
      where: { shop, installed: true },
      data: { catalogChangedAt: now },
    });
  }
  // Only an opted-in installed shop gets a debounced future run. No webhook
  // payload is persisted, and the webhook never performs a long network test.
  await db.qASettings.updateMany({
    where: { shop, installed: true, scheduleEnabled: true },
    data: { nextRunAt: new Date(+now + 5 * 60000) },
  });
}
export async function queueRun(
  shop: string,
  trigger = "manual",
  resumeId?: string,
  request?: unknown,
  parentRunId?: string,
  conversationRunId?: string,
) {
  const question =
    trigger === MERCHANT_QUESTION_TRIGGER
      ? questionRequest.parse(request)
      : null;
  await settingsFor(shop);
  await recoverInterrupted(new Date(), shop);
  return db.$transaction(async (tx) => {
    const current = await tx.qASettings.findUniqueOrThrow({ where: { shop } });
    if (!current.installed) throw new Error("App is uninstalled.");
    if (current.activeRunId) {
      const run = await tx.qARun.findFirst({
        where: { id: current.activeRunId, shop },
      });
      if (run && ["queued", "running"].includes(run.status)) {
        if (
          trigger === MERCHANT_QUESTION_TRIGGER ||
          run.trigger === MERCHANT_QUESTION_TRIGGER
        )
          throw new Error("Another scan is in progress for this store.");
        if (
          run.trigger !== trigger &&
          (isCatalogRun(run.trigger) || isCatalogRun(trigger))
        ) {
          throw new Error("Another scan is in progress for this store.");
        }
        if (resumeId && run.id !== resumeId)
          throw new Error("Another scan is in progress for this store.");
        return run;
      }
    }
    if (resumeId && !isCatalogRun(trigger))
      throw new Error("Catalog scan cannot be resumed.");
    const id = resumeId ?? randomUUID();
    let conversation: { id: string; title: string } | undefined;
    let conversationContext: unknown;
    if (question) {
      if (conversationRunId) {
        const anchor = await tx.qARun.findFirst({
          where: {
            id: conversationRunId,
            shop,
            trigger: { in: [MERCHANT_QUESTION_TRIGGER, "manual"] },
          },
        });
        if (!anchor)
          throw new Error(
            "Conversation not found for this store. Start a new test chat.",
          );
        const saved = anchor.requestJson ? JSON.parse(anchor.requestJson) : {};
        conversation = saved.conversation ?? {
          id: anchor.parentRunId ?? anchor.id,
          title: String(saved.query ?? "Automatic store check").slice(0, 90),
        };
        conversationContext = saved.context;
      } else if (parentRunId && request && typeof request === "object") {
        const saved = request as {
          conversation?: { id: string; title: string };
          context?: unknown;
        };
        conversation = saved.conversation;
        conversationContext = saved.context;
      }
      conversation ??= { id, title: question.query.slice(0, 90) };
    }
    if (resumeId) {
      const prior = trigger === CATALOG_REVIEW_TRIGGER
        ? await tx.qARun.findFirst({ where: { id, shop, trigger } })
        : null;
      const resumed = await tx.qARun.updateMany({
        where: {
          id,
          shop,
          trigger,
          status: { in: ["error", "paused"] },
          discoveryJson: { not: null },
        },
        data: {
          status: "queued",
          error: null,
          finishedAt: null,
          notBefore: null,
          ...(prior ? { requestJson: JSON.stringify({ mode: parseCatalogReviewMode(prior.requestJson) }) } : {}),
          ...(trigger === CATALOG_COVERAGE_TRIGGER ? { retryCount: 0 } : {}),
        },
      });
      if (!resumed.count) throw new Error("Catalog scan cannot be resumed.");
    }
    const slot = await tx.qASettings.updateMany({
      where: { shop, activeRunId: current.activeRunId },
      data: { activeRunId: id },
    });
    if (!slot.count)
      throw new Error("Another run was queued. Refresh the dashboard.");
    return resumeId
      ? tx.qARun.findUniqueOrThrow({ where: { id } })
      : tx.qARun.create({
          data: {
            id,
            shop,
            trigger,
            notBefore: null,
            requestJson: question
              ? JSON.stringify({
                  ...question,
                  conversation,
                  ...(conversationContext
                    ? { context: conversationContext }
                    : {}),
                  ...(request &&
                  typeof request === "object" &&
                  (request as any).context
                    ? { context: (request as any).context }
                    : {}),
                })
              : request
                ? JSON.stringify(request)
                : null,
            parentRunId: parentRunId ?? null,
          },
        });
  });
}
export async function queueRetest(shop: string, parentRunId: string) {
  const parent = await db.qARun.findFirst({
    where: { id: parentRunId, shop, status: { in: ["complete", "error"] } },
    include: { results: true },
  });
  if (
    !parent ||
    [
      PRODUCT_TRIGGER_NAME,
      CATALOG_REVIEW_TRIGGER,
      CATALOG_COVERAGE_TRIGGER,
    ].includes(parent.trigger)
  )
    throw new Error("Completed policy test not found for this store.");
  const saved = parent.requestJson ? JSON.parse(parent.requestJson) : {};
  saved.conversation ??= {
    id: parent.parentRunId ?? parent.id,
    title: String(saved.query ?? "Automatic store check").slice(0, 90),
  };
  const request =
    parent.trigger === MERCHANT_QUESTION_TRIGGER
      ? saved
      : {
          ...saved,
          questions:
            saved.questions ??
            parent.results.map((r) => ({
              id: r.questionId,
              query: r.question,
            })),
        };
  return queueRun(
    shop,
    parent.trigger === MERCHANT_QUESTION_TRIGGER
      ? MERCHANT_QUESTION_TRIGGER
      : "manual",
    undefined,
    request,
    parent.id,
  );
}
const PRODUCT_TRIGGER_NAME = "product_demo";
/** A stale Stop form must never cancel a newer test or a catalog job. */
export async function stopQaRun(shop: string, runId: string, now = new Date()) {
  if (!runId) throw new Error("Refresh the dashboard and choose the test to stop.");
  return db.$transaction(async (tx) => {
    const changed = await tx.qARun.updateMany({
      where: {
        id: runId, shop, status: { in: ["queued", "running"] },
        trigger: { notIn: [CATALOG_REVIEW_TRIGGER, CATALOG_COVERAGE_TRIGGER] },
      },
      data: {
        status: "error", error: "Stopped by merchant. Saved answers are retained.",
        finishedAt: now, notBefore: null, leaseToken: null, leaseUntil: null,
      },
    });
    if (changed.count) await tx.qASettings.updateMany({
      where: { shop, activeRunId: runId }, data: { activeRunId: null },
    });
    return changed.count > 0;
  });
}
export async function recoverInterrupted(now = new Date(), shop?: string) {
  const stale = await db.qARun.findMany({
    where: {
      ...(shop ? { shop } : {}),
      status: "running",
      leaseUntil: { lt: now },
    },
  });
  for (const run of stale)
    await db.$transaction(async (tx) => {
      const changed = await tx.qARun.updateMany({
        where: { id: run.id, status: "running", leaseUntil: { lt: now } },
        data: {
          status: "error",
          error: isCatalogRun(run.trigger)
            ? "Catalog worker interrupted. Resume from the last saved batch, or start a new scan."
            : "Worker interrupted. Previously sent questions were not automatically repeated.",
          finishedAt: now,
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (changed.count)
        await tx.qASettings.updateMany({
          where: { shop: run.shop, activeRunId: run.id },
          data: { activeRunId: null },
        });
    });
}
export async function claimRun(id: string) {
  const token = randomUUID(),
    now = new Date();
  const claimed = await db.qARun.updateMany({
    where: {
      id,
      status: "queued",
      OR: [{ notBefore: null }, { notBefore: { lte: now } }],
    },
    data: {
      status: "running",
      startedAt: now,
      notBefore: null,
      leaseToken: token,
      leaseUntil: new Date(+now + LEASE_MS),
    },
  });
  return claimed.count ? token : null;
}
export async function ownsRun(id: string, shop: string, token: string) {
  const [run, settings] = await Promise.all([
    db.qARun.findFirst({
      where: { id, shop, status: "running", leaseToken: token },
    }),
    db.qASettings.findUnique({ where: { shop } }),
  ]);
  return !!run && !!settings?.installed;
}
export async function readDashboard(shop: string) {
  const settings = await settingsFor(shop);
  const cutoff = new Date(
    Date.now() - Math.min(30, Math.max(1, settings.retentionDays)) * 86400000,
  );
  await db.qARun.deleteMany({
    where: {
      shop,
      status: { in: ["complete", "error"] },
      createdAt: { lt: cutoff },
    },
  });
  await db.qAAlert.deleteMany({ where: { shop, createdAt: { lt: cutoff } } });
  const [runs, alerts] = await Promise.all([
    db.qARun.findMany({
      where: {
        shop,
        trigger: { notIn: [CATALOG_REVIEW_TRIGGER, CATALOG_COVERAGE_TRIGGER] },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { results: { orderBy: { questionId: "asc" } } },
    }),
    db.qAAlert.findMany({
      where: { shop, readAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);
  return { settings, runs, alerts };
}
export async function disableShop(shop: string, erase = false) {
  await db.$transaction(async (tx) => {
    // Prevent an in-flight worker from recreating erased records.
    await tx.qASettings.upsert({
      where: { shop },
      create: { shop, installed: false, activeRunId: null },
      update: {
        installed: false,
        scheduleEnabled: false,
        nextRunAt: null,
        activeRunId: null,
      },
    });
    await tx.qALibraryQuestion.deleteMany({ where: { shop } });
    await tx.qADocument.deleteMany({ where: { shop } });
    await tx.qADocumentUsage.deleteMany({ where: { shop } });
    await tx.refundPolicyDraft.deleteMany({ where: { shop } });
    await tx.catalogReviewRun.deleteMany({ where: { shop } });
    await tx.qARun.deleteMany({ where: { shop } });
    await tx.qAAlert.deleteMany({ where: { shop } });
    await tx.session.deleteMany({ where: { shop } });
    if (erase) {
      await tx.productSnapshot.deleteMany({ where: { shop } });
      await tx.batchAudit.deleteMany({ where: { shop } });
      await tx.qASettings.deleteMany({ where: { shop } });
    }
  });
  await purgeSearchIndexes(shop).catch(()=>console.error("Typesense shop cleanup needs retry."));
}
