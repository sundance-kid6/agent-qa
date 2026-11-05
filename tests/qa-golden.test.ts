import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  gradePolicyAnswer,
  summarize,
  truthFingerprint,
} from "../app/services/qa/grader";
import { workerAuthorized } from "../app/services/qa/worker-auth";
const dataset = JSON.parse(
  readFileSync(
    new URL("../docs/agent-qa/golden/cases.json", import.meta.url),
    "utf8",
  ),
);
import { referenceTruth } from "./fixtures/qa-truth";
for (const c of dataset.cases)
  test(`${c.id}: ${c.rationale}`, () => {
    const actual = gradePolicyAnswer(
      c.questionId,
      c.answer,
      c.transport ?? "answered_unverified",
      referenceTruth(c),
    );
    assert.equal(
      actual.verdict,
      c.expected,
      JSON.stringify({ question: c.questionId, answer: c.answer, actual }),
    );
  });
test("unknowns are excluded from the score and disclosed in coverage", () => {
  const grades = ["correct", "wrong", "needs_review", "truth_unavailable"].map(
    (verdict) => ({ verdict, explanation: "", evidence: [], scope: "" }),
  ) as any;
  assert.deepEqual(
    [summarize(grades).score, summarize(grades).coverage],
    [50, 50],
  );
  assert.equal(summarize(grades.slice(2)).score, null);
});
test("capture timestamps do not generate false settings-drift events", () => {
  const a = referenceTruth({}),
    b = referenceTruth({});
  b.capturedAt = "later";
  b.rules.profiles[0].updatedAt = "later";
  assert.equal(truthFingerprint(a), truthFingerprint(b));
  b.rules.profiles[0].returnRules!.returnWindowDays = 14;
  assert.notEqual(truthFingerprint(a), truthFingerprint(b));
});
test("cron endpoint authorization rejects missing, short and wrong secrets", () => {
  const secret = "a".repeat(32);
  assert.equal(workerAuthorized(null, secret), false);
  assert.equal(workerAuthorized("Bearer " + secret, undefined), false);
  assert.equal(workerAuthorized("Bearer wrong", secret), false);
  assert.equal(workerAuthorized("Bearer " + secret, secret), true);
});
