import {
  MERCHANT_QUESTION_TRIGGER,
  questionRequest,
  assessMerchantAnswer,
} from "./merchant-question";
import { CATALOG_REVIEW_TRIGGER } from "../catalog-review/contract";
import { executeCatalogReview } from "../catalog-review/worker.server";
import {
  executeProductRun,
  type ProductDeps,
  PRODUCT_TRIGGER,
} from "../products/runner.server";
import { createHash } from "node:crypto";
import db from "../../db.server";
import {
  readReturnsTruth,
  type TruthAdmin,
  type ReturnsTruth,
} from "../returns-truth.server";
import {
  gradePolicyAnswer,
  summarize,
  truthFingerprint,
  type Grade,
} from "./grader";
import { ask, discover, questions, pause, type Probe } from "./client.server";
import { generateStoreQuestions } from "./questions.server";
import { billingState } from "./billing.server";
import {
  claimRun,
  ownsRun,
  LEASE_MS,
  recoverInterrupted,
  queueRun,
} from "./store.server";
export type RunDeps = ProductDeps & {
  adminFor: (shop: string) => Promise<TruthAdmin>;
  ask?: typeof ask;
  discover?: typeof discover;
  pause?: typeof pause;
  questions?: Array<{ id: string; query: string }>;
};
const fingerprint = (s: string) => createHash("sha256").update(s).digest("hex");
export async function executeRun(id: string, deps: RunDeps) {
  const candidate = await db.qARun.findUnique({ where: { id } });
  if (candidate?.trigger === CATALOG_REVIEW_TRIGGER) {
    await executeCatalogReview(candidate.id, candidate.shop, deps.adminFor);
    return;
  }
  if (candidate?.trigger === PRODUCT_TRIGGER) {
    await executeProductRun(id, deps);
    return;
  }
  const token = await claimRun(id);
  if (!token) return;
  const run = await db.qARun.findUniqueOrThrow({ where: { id } });
  let stage = "Shopify session access";
  try {
    if (!(await ownsRun(id, run.shop, token))) return;
    const admin = await deps.adminFor(run.shop);
    stage = "plan verification";
    const billing = await billingState(admin);
    if (!billing.allowed) throw new Error("Paid features are not configured.");
    stage = "Shopify policy settings read";
    const truth = await readReturnsTruth(admin);
    if (truth.shop && truth.shop !== run.shop)
      throw new Error("Truth snapshot belongs to a different store.");
    // Keep the source snapshot even if discovery cannot start.
    await db.qARun.updateMany({
      where: { id, leaseToken: token },
      data: { truthJson: JSON.stringify(truth) },
    });
    stage = "answer service discovery";
    const discovery = await (deps.discover ?? discover)(run.shop);
    await db.qARun.updateMany({
      where: { id, leaseToken: token },
      data: {
        truthJson: JSON.stringify(truth),
        discoveryJson: JSON.stringify(discovery.raw),
      },
    });
    const settings = await db.qASettings.findUniqueOrThrow({
      where: { shop: run.shop },
    });
    const context = { country: settings.country, language: settings.language };
    const custom =
      run.trigger === MERCHANT_QUESTION_TRIGGER
        ? questionRequest.parse(JSON.parse(run.requestJson ?? "null"))
        : null;
    const qs = custom
      ? [{ id: "merchant-question", query: custom.query }]
      : (deps.questions ?? generateStoreQuestions(truth, context));
    stage = "buyer question execution";
    const grades: Grade[] = [];
    let stop = !discovery.available;
    for (const q of qs) {
      if (!(await ownsRun(id, run.shop, token))) return;
      const probe: Probe = stop
        ? {
            status: "skipped",
            answer: null,
            raw: {
              reason: "Endpoint unavailable or rate limited; no request sent.",
            },
            elapsedMs: 0,
            rateLimited: false,
          }
        : await (deps.ask ?? ask)(run.shop, q.query, context);
      const grade = custom
        ? assessMerchantAnswer(custom.topic, probe.answer, probe.status, truth)
        : gradePolicyAnswer(q.id, probe.answer, probe.status, truth);
      grades.push(grade);
      if (!(await ownsRun(id, run.shop, token))) return;
      await db.qAResult.create({
        data: {
          runId: id,
          questionId: q.id,
          question: q.query,
          answer: probe.answer,
          transport: probe.status,
          verdict: grade.verdict,
          explanation: grade.explanation,
          evidenceJson: JSON.stringify(grade.evidence),
          rawJson: JSON.stringify(probe.raw),
          elapsedMs: probe.elapsedMs,
        },
      });
      await db.qARun.updateMany({
        where: { id, leaseToken: token },
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
      stop = stop || probe.rateLimited;
      if (!stop) await (deps.pause ?? pause)(1100);
    }
    stage = "final Shopify settings verification";
    const finalTruth = await readReturnsTruth(admin);
    const stable = truthFingerprint(truth) === truthFingerprint(finalTruth);
    if (!stable) {
      for (let i = 0; i < grades.length; i++) {
        if (
          ["endpoint_error", "skipped", "missing"].includes(grades[i].verdict)
        )
          continue;
        grades[i] = {
          ...grades[i],
          verdict: "needs_review",
          explanation:
            "Store settings changed or became unavailable while this run was in progress. Compare both snapshots and rerun once stable.",
        };
        await db.qAResult.updateMany({
          where: { runId: id, questionId: qs[i].id },
          data: {
            verdict: grades[i].verdict,
            explanation: grades[i].explanation,
          },
        });
      }
    }
    const summary = {
      ...summarize(grades),
      ...(custom
        ? {
            score: null,
            graded: 0,
            coverage: 0,
            label:
              "Merchant-authored question; human review required. No automatic correctness score.",
          }
        : {}),
      stable,
    };
    const previous = await db.qARun.findFirst({
      where: {
        shop: run.shop,
        status: "complete",
        trigger: custom
          ? MERCHANT_QUESTION_TRIGGER
          : {
              notIn: [
                PRODUCT_TRIGGER,
                CATALOG_REVIEW_TRIGGER,
                MERCHANT_QUESTION_TRIGGER,
              ],
            },
        id: { not: id },
      },
      orderBy: { createdAt: "desc" },
      include: { results: true },
    });
    await db.$transaction(async (tx) => {
      const settings = await tx.qASettings.findUnique({
        where: { shop: run.shop },
      });
      if (!settings?.installed) return;
      const done = await tx.qARun.updateMany({
        where: { id, leaseToken: token, status: "running" },
        data: {
          status: "complete",
          summaryJson: JSON.stringify(summary),
          finalTruthJson: JSON.stringify(finalTruth),
          finishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (!done.count) return;
      await tx.qASettings.updateMany({
        where: { shop: run.shop, activeRunId: id },
        data: { activeRunId: null },
      });
      const alerts: { kind: string; message: string; key: string }[] = [];
      if (!stable)
        alerts.push({
          kind: "settings_changed_during_run",
          message:
            "Settings changed while the check was running. Affected answers need review; no automatic pass or mismatch is claimed.",
          key: "unstable:" + id,
        });
      if (
        previous?.truthJson &&
        truthFingerprint(JSON.parse(previous.truthJson) as ReturnsTruth) !==
          truthFingerprint(truth)
      )
        alerts.push({
          kind: "settings_changed",
          message:
            "The policy or structured return settings changed since the previous completed run.",
          key:
            "truth:" + previous.id + ":" + fingerprint(truthFingerprint(truth)),
        });
      const oldSummary =
        !custom && previous?.summaryJson
          ? JSON.parse(previous.summaryJson)
          : null;
      const gradedIds = grades
        .map((g, i) =>
          ["correct", "wrong", "missing", "off_topic"].includes(g.verdict)
            ? qs[i].id
            : null,
        )
        .filter(Boolean)
        .sort()
        .join(",");
      const oldGradedIds = previous?.results
        .filter((r) =>
          ["correct", "wrong", "missing", "off_topic"].includes(r.verdict),
        )
        .map((r) => r.questionId)
        .sort()
        .join(",");
      if (
        summary.score !== null &&
        oldSummary?.score !== null &&
        oldSummary?.score !== undefined &&
        gradedIds === oldGradedIds &&
        summary.score < oldSummary.score
      )
        alerts.push({
          kind: "score_drop",
          message:
            "The supported-fact score fell on the same set of graded questions.",
          key: "score:" + previous!.id + ":" + summary.score,
        });
      for (let i = 0; i < grades.length; i++)
        if (
          !custom &&
          ["wrong", "source_conflict"].includes(grades[i].verdict) &&
          !previous?.results.some(
            (r) => r.questionId === qs[i].id && r.verdict === grades[i].verdict,
          )
        )
          alerts.push({
            kind: grades[i].verdict,
            message: qs[i].query + " " + grades[i].explanation,
            key:
              qs[i].id +
              ":" +
              grades[i].verdict +
              ":" +
              fingerprint(truthFingerprint(truth)) +
              ":" +
              (previous?.id ?? "first"),
          });
      if (settings.alertsEnabled)
        for (const alert of alerts)
          await tx.qAAlert.upsert({
            where: {
              shop_fingerprint: { shop: run.shop, fingerprint: alert.key },
            },
            create: {
              shop: run.shop,
              runId: id,
              kind: alert.kind,
              message: alert.message,
              fingerprint: alert.key,
            },
            update: {},
          });
    });
  } catch {
    await db.qARun.updateMany({
      where: { id, leaseToken: token },
      data: {
        status: "error",
        // Stage is a fixed internal label. Never save exception messages, which
        // may contain upstream credentials, headers or customer information.
        error: `The run stopped during ${stage}. Check the deployed configuration and service availability. Saved evidence is retained.`,
        finishedAt: new Date(),
        leaseToken: null,
        leaseUntil: null,
      },
    });
    await db.qASettings.updateMany({
      where: { shop: run.shop, activeRunId: id },
      data: { activeRunId: null },
    });
  }
}
export async function queueDue(now = new Date()) {
  await recoverInterrupted(now);
  const due = await db.qASettings.findMany({
    where: {
      installed: true,
      scheduleEnabled: true,
      nextRunAt: { lte: now },
      activeRunId: null,
    },
    take: 20,
  });
  for (const setting of due) {
    const claimed = await db.qASettings.updateMany({
      where: {
        shop: setting.shop,
        nextRunAt: setting.nextRunAt,
        scheduleEnabled: true,
        activeRunId: null,
      },
      data: { nextRunAt: new Date(+now + setting.intervalHours * 3600000) },
    });
    if (claimed.count) {
      try {
        await queueRun(setting.shop, "schedule");
      } catch (error) {
        if (
          !(error instanceof Error) ||
          error.message !== "Another scan is in progress for this store."
        )
          throw error;
        await db.qASettings.updateMany({
          where: {
            shop: setting.shop,
            scheduleEnabled: true,
            nextRunAt: new Date(+now + setting.intervalHours * 3600000),
          },
          data: { nextRunAt: setting.nextRunAt },
        });
      }
    }
  }
  await db.catalogReviewRun.deleteMany({
    where: {
      createdAt: { lt: new Date(+now - 30 * 86400000) },
      proposals: {
        none: { status: { in: ["applying", "undoing", "write_uncertain"] } },
      },
    },
  });
  // Expired history is removed by a worker, including associated question rows.
  for (const s of await db.qASettings.findMany()) {
    const before = new Date(
      +now - Math.min(30, Math.max(1, s.retentionDays)) * 86400000,
    );
    await db.qARun.deleteMany({
      where: {
        shop: s.shop,
        status: { in: ["complete", "error"] },
        createdAt: { lt: before },
      },
    });
    await db.qAAlert.deleteMany({
      where: { shop: s.shop, createdAt: { lt: before } },
    });
  }
}
declare global {
  var qaDraining: Promise<void> | undefined;
}
export function drainQueue(deps: RunDeps) {
  if (global.qaDraining) return global.qaDraining;
  global.qaDraining = (async () => {
    try {
      for (let n = 0; n < 20; n++) {
        const next = await db.qARun.findFirst({
          where: { status: "queued" },
          orderBy: { createdAt: "asc" },
        });
        if (!next) break;
        await executeRun(next.id, deps);
      }
    } finally {
      global.qaDraining = undefined;
    }
  })();
  return global.qaDraining;
}
