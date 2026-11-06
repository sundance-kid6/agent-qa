import db from "../../db.server";
import { productFixture as fixture } from "./fixture";
import type { RunDeps } from "../qa/runner.server";
import { claimRun, ownsRun, LEASE_MS } from "../qa/store.server";
import { billingState } from "../qa/billing.server";
import { readProductSample, factsHash } from "./catalog.server";
import {
  askProductModel,
  productDemoGate,
  MODEL_DEFAULT,
} from "./model.server";
import { selectByNumericConstraints } from "./numeric-constraints.mjs";
import { evaluateProductAnswer } from "./evaluate";
import type { ProductFact, ProductProbe, ProductSummary } from "./types";
export const PRODUCT_TRIGGER = "product_demo";
export const productQuestions = fixture.questions;
export type ProductDeps = {
  productAsk?: (
    question: string,
    products: ProductFact[],
  ) => Promise<ProductProbe>;
};
const select = (products: ProductFact[]) =>
  fixture.products
    .map((p) => products.find((x) => x.handle === p.handle))
    .filter((p): p is ProductFact => !!p);
export async function executeProductRun(
  id: string,
  deps: RunDeps & ProductDeps,
) {
  const token = await claimRun(id);
  if (!token) return;
  const run = await db.qARun.findUniqueOrThrow({ where: { id } });
  try {
    if (!productDemoGate(run.shop).enabled)
      throw new Error("Demo not enabled.");
    if (!(await ownsRun(id, run.shop, token))) return;
    const admin = await deps.adminFor(run.shop);
    if (!(await billingState(admin)).allowed) throw new Error("Billing gate.");
    const before = await readProductSample(admin, run.shop),
      products = select(before.products);
    if (products.length !== fixture.products.length)
      throw new Error("The complete demo sample is not present.");
    const compatible = factsHash(products) === factsHash(fixture.products);
    await db.qARun.updateMany({
      where: { id, leaseToken: token },
      data: {
        truthJson: JSON.stringify({ ...before, products }),
        discoveryJson: JSON.stringify({
          scope: "product_demo",
          fixtureVersion: fixture.version,
          questionCount: productQuestions.length,
          fixtureCompatible: compatible,
          independentReview: "pending",
          model: process.env.QA_LOCAL_PRODUCT_MODEL || MODEL_DEFAULT,
          validationVersion: "bounded-numeric-v1",
          evaluationVersion: "field-evidence-v2",
          questions: productQuestions.map(({ id, question }) => ({
            id,
            question,
          })),
        }),
      },
    });
    let stopped = false;
    for (const q of productQuestions) {
      if (!(await ownsRun(id, run.shop, token))) return;
      let saved: {
        answer: string | null;
        verdict: string;
        explanation: string;
        evidenceJson: string;
        rawJson: string;
        elapsedMs: number;
        transport: string;
      };
      if (stopped)
        saved = {
          answer: null,
          verdict: "skipped",
          explanation:
            "Local inference was unavailable; no further question was sent.",
          evidenceJson: "[]",
          rawJson: "{}",
          elapsedMs: 0,
          transport: "skipped",
        };
      else
        try {
          const probe = await (deps.productAsk ?? askProductModel)(
            q.question,
            products,
          );
          const validation = selectByNumericConstraints(q.question, products),
            answer = validation ? validation.answer : probe.answer;
          const evaluation = evaluateProductAnswer(q, answer, products);
          saved = {
            answer: JSON.stringify(answer),
            verdict:
              compatible && !validation?.requiresReview
                ? evaluation.verdict
                : "needs_review",
            explanation: !compatible
              ? "Current product facts differ from the author-labelled fixture. Review the source and expected matches before grading."
              : validation?.requiresReview
                ? "The numeric question includes unsupported conditions and needs review."
                : evaluation.explanation,
            evidenceJson: JSON.stringify(
              answer.matches.flatMap((m) =>
                m.evidence.map((e) => ({
                  source: m.handle + " / " + e.field,
                  quote: e.value,
                })),
              ),
            ),
            rawJson: JSON.stringify({
              model: probe.raw,
              rawAnswer: probe.answer,
              numericValidation: validation,
            }),
            elapsedMs: probe.elapsedMs,
            transport: "local_model_answer",
          };
        } catch {
          stopped = true;
          saved = {
            answer: null,
            verdict: "endpoint_error",
            explanation:
              "Local model could not provide a complete valid answer. Start the configured local model and rerun; no store data was changed.",
            evidenceJson: "[]",
            rawJson: "{}",
            elapsedMs: 0,
            transport: "local_model_error",
          };
        }
      if (!(await ownsRun(id, run.shop, token))) return;
      await db.qAResult.create({
        data: { runId: id, questionId: q.id, question: q.question, ...saved },
      });
      await db.qARun.updateMany({
        where: { id, leaseToken: token },
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
    }
    const after = await readProductSample(admin, run.shop),
      afterProducts = select(after.products);
    const stable = factsHash(products) === factsHash(afterProducts);
    if (!stable)
      await db.qAResult.updateMany({
        where: {
          runId: id,
          verdict: { in: ["correct", "wrong", "needs_review"] },
        },
        data: {
          verdict: "needs_review",
          explanation:
            "Product facts changed during the run. Compare the two snapshots and rerun once stable.",
        },
      });
    await db.$transaction(async (tx) => {
      const settings = await tx.qASettings.findUnique({
        where: { shop: run.shop },
      });
      if (!settings?.installed) return;
      const results = await tx.qAResult.findMany({ where: { runId: id } });
      const summary: ProductSummary = {
        scope: "product_demo",
        total: productQuestions.length,
        passed: results.filter((r) => r.verdict === "correct").length,
        failed: results.filter((r) => r.verdict === "wrong").length,
        needsReview: results.filter((r) => r.verdict === "needs_review").length,
        errors: results.filter((r) =>
          ["endpoint_error", "skipped"].includes(r.verdict),
        ).length,
        stable,
        fixtureCompatible: compatible,
        productCount: products.length,
        independentReview: "pending",
      };
      const done = await tx.qARun.updateMany({
        where: { id, status: "running", leaseToken: token },
        data: {
          status: "complete",
          summaryJson: JSON.stringify(summary),
          finalTruthJson: JSON.stringify({ ...after, products: afterProducts }),
          finishedAt: new Date(),
          leaseToken: null,
          leaseUntil: null,
        },
      });
      if (done.count)
        await tx.qASettings.updateMany({
          where: { shop: run.shop, activeRunId: id },
          data: { activeRunId: null },
        });
    });
  } catch {
    await db.qARun.updateMany({
      where: { id, leaseToken: token, status: "running" },
      data: {
        status: "error",
        error:
          "Product demonstration could not finish. Verify product-read access, complete sample availability and local demo configuration. Partial results are retained.",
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
