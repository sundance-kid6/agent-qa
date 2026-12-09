import { PHASE_ONE_QUESTIONS } from "./phase-one";

export type ProgressRun = {
  status: string;
  trigger: string;
  requestJson: string | null;
  notBefore: Date | string | null;
  discoveryJson: string | null;
  results: { questionId: string; transport: string }[];
};

/** Match the worker's frozen question set and retry rules, never an elapsed-time estimate. */
export function qaRunProgress(run: ProgressRun) {
  if (["catalog_review", "catalog_coverage", "product_demo"].includes(run.trigger))
    return null;
  let questions: { id: string; query: string }[] = PHASE_ONE_QUESTIONS;
  try {
    const saved = JSON.parse(run.requestJson ?? "{}");
    if (run.trigger === "merchant_question") {
      questions = [{ id: "merchant-question", query: String(saved.query ?? "Buyer question") }];
    } else if (Array.isArray(saved.questions) && saved.questions.length &&
      saved.questions.every((q: unknown) => q && typeof q === "object" &&
        "id" in q && typeof q.id === "string" && "query" in q && typeof q.query === "string")) {
      questions = saved.questions;
    }
  } catch { /* Older runs can have no readable frozen request yet. */ }
  const ids = [...new Set(questions.map(q => q.id))];
  const completedIds = new Set(run.results.filter(r =>
    ids.includes(r.questionId) && !["http_error", "skipped"].includes(r.transport),
  ).map(r => r.questionId));
  const completed = completedIds.size;
  const total = ids.length;
  const next = ids.findIndex(id => !completedIds.has(id));
  const waiting = run.status === "queued" && Boolean(run.notBefore);
  const finalizing = run.status === "running" && completed === total;
  const message = waiting
    ? "Shopify asked us to wait. This test will retry automatically after the cooldown. Saved answers will not be repeated."
    : run.status === "queued"
      ? "Your test is queued. It will start automatically; you can leave this page."
      : finalizing
        ? "All answers are saved. Verifying the store's settings before finishing."
        : !run.discoveryJson && completed === 0
          ? "Preparing your store's policy information and answer service."
          : `Checking question ${next + 1} of ${total}. Answers are saved as they arrive.`;
  return { completed, total, waiting, finalizing, message };
}
