import { qaAiEnabled } from "./ai-grader.server";
import { requestDeliveryReadAccess } from "./delivery-access.server";
import {
  MERCHANT_QUESTION_TRIGGER,
  questionRequest,
} from "./merchant-question";
import { productDemoGate } from "../products/model.server";
import { PRODUCT_TRIGGER } from "../products/runner.server";
import { z } from "zod";
import db from "../../db.server";
import { authenticate, unauthenticated } from "../../shopify.server";
import {
  readDashboard,
  queueRun,
  queueRetest,
  recoverInterrupted,
} from "./store.server";
import { drainQueue } from "./runner.server";
import { billingState, proposedPlans } from "./billing.server";
export const workerDeps = {
  adminFor: async (shop: string) => (await unauthenticated.admin(shop)).admin,
};
export function kickWorker() {
  void drainQueue(workerDeps).catch(() =>
    console.error("Agent QA worker failed; queued runs remain recoverable."),
  );
}
export async function loadDashboard(request: Request) {
  const { session, admin } = await authenticate.admin(request);
  const prior = await db.qASettings.findUnique({
    where: { shop: session.shop },
  });
  if (prior && !prior.installed) {
    const response = await admin.graphql(
      "#graphql\nquery AgentQAInstallation { currentAppInstallation { id } }",
    );
    const body = (await response.json()) as {
      data?: { currentAppInstallation?: { id: string } };
      errors?: unknown[];
    };
    if (
      !response.ok ||
      body.errors?.length ||
      !body.data?.currentAppInstallation?.id
    )
      throw new Response("Reinstall the app to continue.", { status: 403 });
    await db.qASettings.update({
      where: { shop: session.shop },
      data: { installed: true },
    });
  }
  await recoverInterrupted(new Date(), session.shop);
  const data = await readDashboard(session.shop);
  if (
    data.runs.some(
      (r) =>
        r.status === "queued" && (!r.notBefore || r.notBefore <= new Date()),
    )
  )
    kickWorker();
  return {
    ...data,
    billing: await billingState(admin),
    plans: proposedPlans,
    schedulerEnabled: process.env.QA_SCHEDULER_ENABLED === "1",
    productDemo: productDemoGate(session.shop),
    aiAssessmentEnabled: qaAiEnabled(session.shop),
  };
}
export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
const settingsInput = z.object({
  intervalHours: z.coerce
    .number()
    .int()
    .refine((v) => [24, 168].includes(v)),
  retentionDays: z.coerce.number().int().min(1).max(30),
  country: z.string().regex(/^[A-Z]{2}$/),
  language: z.string().regex(/^[a-z]{2}$/),
});
const reviewVerdicts = z.enum([
  "correct",
  "wrong",
  "missing",
  "off_topic",
  "needs_review",
  "truth_unavailable",
  "source_conflict",
]);
export async function dashboardAction(request: Request) {
  const { session, admin, scopes } = await authenticate.admin(request),
    shop = session.shop;
  const form = await request.formData(),
    intent = String(form.get("intent") ?? "run");
  try {
    if (intent === "delivery_access") {
      const result = await requestDeliveryReadAccess(scopes);
      return {
        error: result.ready ? null : result.message,
        message: result.ready ? result.message : null,
      };
    }
    if (intent === "retest") {
      if (!(await billingState(admin)).allowed)
        return { error: "Paid features are not configured.", message: null };
      const run = await queueRetest(shop, String(form.get("runId") ?? ""));
      kickWorker();
      return {
        error: null,
        message:
          "Retest queued using the same questions and buyer context. New results will be linked to the previous test.",
        runId: run.id,
      };
    }
    if (intent === "ask_question") {
      const billing = await billingState(admin);
      if (!billing.allowed) return { error: billing.reason, message: null };
      const question = questionRequest.parse({
        query: form.get("query"),
        topic: form.get("topic"),
      });
      const run = await queueRun(
        shop,
        MERCHANT_QUESTION_TRIGGER,
        undefined,
        question,
        undefined,
        String(form.get("conversationRunId") ?? "") || undefined,
      );
      kickWorker();
      return {
        error: null,
        message:
          "Question queued. The store answer and available evidence will appear here.",
        runId: run.id,
      };
    }
    if (intent === "product_run") {
      if (!productDemoGate(shop).enabled)
        return {
          error: "Product demonstration is not enabled for this store.",
          message: null,
        };
      if (!(await billingState(admin)).allowed)
        return { error: "Paid features are not configured.", message: null };
      const run = await queueRun(shop, PRODUCT_TRIGGER);
      kickWorker();
      return {
        error: null,
        message:
          "Product test queued. Results and evidence are saved as they arrive.",
        runId: run.id,
      };
    }
    if (intent === "cancel") {
      const now = new Date();
      await db.$transaction(async (tx) => {
        const active = await tx.qARun.findMany({
          where: { shop, status: { in: ["queued", "running"] } },
          select: { id: true },
        });
        if (!active.length) return;
        const ids = active.map((r) => r.id);
        await tx.qARun.updateMany({
          where: { shop, id: { in: ids }, status: { in: ["queued", "running"] } },
          data: {
            status: "error",
            error: "Stopped by merchant. Saved answers are retained.",
            finishedAt: now,
            notBefore: null,
            leaseToken: null,
            leaseUntil: null,
          },
        });
        await tx.qASettings.updateMany({
          where: { shop, activeRunId: { in: ids } },
          data: { activeRunId: null },
        });
      });
      return {
        error: null,
        message:
          "Active test stopped. Saved answers were kept; you can start a new test now.",
      };
    }
    if (intent === "run") {
      const billing = await billingState(admin);
      if (!billing.allowed) return { error: billing.reason, message: null };
      const run = await queueRun(shop);
      kickWorker();
      return {
        error: null,
        message:
          "Run queued. You can leave this screen; results are saved as they arrive.",
        runId: run.id,
      };
    }
    if (intent === "settings") {
      const parsed = settingsInput.parse({
        intervalHours: form.get("intervalHours"),
        retentionDays: form.get("retentionDays"),
        country: String(form.get("country") ?? "").toUpperCase(),
        language: form.get("language"),
      });
      const scheduleEnabled = form.get("scheduleEnabled") === "on";
      await db.qASettings.update({
        where: { shop },
        data: {
          ...parsed,
          scheduleEnabled,
          alertsEnabled: form.get("alertsEnabled") === "on",
          nextRunAt: scheduleEnabled
            ? new Date(Date.now() + parsed.intervalHours * 3600000)
            : null,
        },
      });
      return {
        error: null,
        message:
          "Preferences saved. Scheduled runs require the hosted worker to be running.",
      };
    }
    if (intent === "review") {
      const resultId = String(form.get("resultId") ?? ""),
        verdict = reviewVerdicts.parse(form.get("verdict")),
        note = String(form.get("note") ?? "").trim();
      if (note.length < 5 || note.length > 1000)
        throw new Error("Add a review note of 5–1,000 characters.");
      const result = await db.qAResult.findFirst({
        where: { id: resultId, run: { shop } },
      });
      if (!result) throw new Error("Result not found.");
      await db.qAResult.updateMany({
        where: { id: result.id, run: { shop } },
        data: {
          reviewedVerdict: verdict,
          reviewNote: note,
          reviewedAt: new Date(),
        },
      });
      return {
        error: null,
        message: "Human review saved separately from the automated verdict.",
      };
    }
    if (intent === "dismiss") {
      await db.qAAlert.updateMany({
        where: { shop, id: String(form.get("alertId") ?? "") },
        data: { readAt: new Date() },
      });
      return { error: null, message: "Alert marked read." };
    }
    return { error: "Unknown action.", message: null };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      error:
        error instanceof z.ZodError
          ? "Check the submitted values."
          : error instanceof Error
            ? error.message
            : "The action could not be completed.",
      message: null,
    };
  }
}
