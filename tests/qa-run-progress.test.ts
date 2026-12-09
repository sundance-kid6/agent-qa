import test from "node:test";
import assert from "node:assert/strict";
import { qaRunProgress, type ProgressRun } from "../app/services/qa/run-progress";
import { PHASE_ONE_QUESTIONS } from "../app/services/qa/phase-one";
const run = (overrides: Partial<ProgressRun> = {}): ProgressRun => ({
  trigger: "manual", status: "running", requestJson: null, notBefore: null,
  discoveryJson: "{}", results: [], ...overrides,
});
test("progress uses saved unique checks and excludes unanswered retries", () => {
  const result = qaRunProgress(run({ results: [
    { questionId: PHASE_ONE_QUESTIONS[0].id, transport: "answered_unverified" },
    { questionId: PHASE_ONE_QUESTIONS[0].id, transport: "answered_unverified" },
    { questionId: PHASE_ONE_QUESTIONS[1].id, transport: "http_error" },
    { questionId: PHASE_ONE_QUESTIONS[2].id, transport: "skipped" },
    { questionId: "foreign-question", transport: "answered_unverified" },
  ] }));
  assert.equal(result?.completed, 1);
  assert.equal(result?.total, 15);
  assert.match(result!.message, /Checking question 2 of 15/);
});
test("cooldown, preparation and final verification have distinct messages", () => {
  assert.match(qaRunProgress(run({ status: "queued", notBefore: new Date() }))!.message, /retry automatically/);
  assert.match(qaRunProgress(run({ status: "queued" }))!.message, /queued/);
  assert.match(qaRunProgress(run({ discoveryJson: null }))!.message, /Preparing/);
  const final = qaRunProgress(run({ results: PHASE_ONE_QUESTIONS.map(q => ({ questionId: q.id, transport: "answered_unverified" })) }))!;
  assert.equal(final.completed, 15);
  assert.equal(final.finalizing, true);
  assert.match(final.message, /Verifying/);
});
test("retests use their frozen size and merchant questions use one check", () => {
  const prior = run({ requestJson: JSON.stringify({ questions: [{ id: "old-question", query: "Old suite question" }] }), results: [{ questionId: "old-question", transport: "answered_unverified" }] });
  assert.equal(qaRunProgress(prior)?.total, 1);
  assert.equal(qaRunProgress(prior)?.completed, 1);
  assert.equal(qaRunProgress(run({ trigger: "merchant_question" }))?.total, 1);
  assert.equal(qaRunProgress(run({ requestJson: "bad-json" }))?.total, 15);
  for (const trigger of ["catalog_review", "catalog_coverage", "product_demo"])
    assert.equal(qaRunProgress(run({ trigger })), null);
});
