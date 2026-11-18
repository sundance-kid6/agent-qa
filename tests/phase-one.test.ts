import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PHASE_ONE_QUESTIONS,
  guidanceFor,
  compareQuestionRuns,
  retryDelayMs,
} from "../app/services/qa/phase-one";
import { referenceTruth } from "./fixtures/qa-truth";
import {
  validateAssessment,
  assessmentSources,
} from "../app/services/qa/assessment";
test("Phase 1 has 15 fixed, unique questions covering the promised policy topics", () => {
  assert.equal(PHASE_ONE_QUESTIONS.length, 15);
  assert.equal(new Set(PHASE_ONE_QUESTIONS.map((q) => q.id)).size, 15);
  for (const topic of [
    "returns",
    "used-items",
    "cancellation",
    "shipping",
    "pickup",
  ])
    assert.ok(PHASE_ONE_QUESTIONS.some((q) => q.category === topic));
});
test("fix guidance uses only the installed Shopify settings and does not invent missing facts", () => {
  const t = referenceTruth({});
  const g = guidanceFor("returns", "fixture.myshopify.com", t);
  assert.match(
    g.settingsUrl,
    /^https:\/\/admin.shopify.com\/store\/fixture\/settings\/legal$/,
  );
  assert.match(g.expectedAnswer, /30/);
  assert.throws(() => guidanceFor("returns", "evil.com/path", t));
  t.rules.status = "unavailable";
  t.policy = { status: "missing", body: null, url: null };
  t.policies = [];
  assert.match(
    guidanceFor("returns", "fixture.myshopify.com", t).expectedAnswer,
    /not available/i,
  );
});
test("before/after comparisons require the exact question and context", () => {
  const before = {
    country: "US",
    language: "en",
    results: [
      { question: "Can I return it?", verdict: "wrong", answer: "30 days" },
    ],
  };
  const after = {
    country: "US",
    language: "en",
    results: [
      { question: "Can I return it?", verdict: "correct", answer: "14 days" },
    ],
  };
  assert.equal(compareQuestionRuns(before, after)[0].change, "resolved");
  assert.equal(
    compareQuestionRuns(before, { ...after, country: "CA" }).length,
    0,
  );
  assert.equal(
    compareQuestionRuns(before, {
      ...after,
      results: [
        { ...after.results[0], question: "Can used items be returned?" },
      ],
    }).length,
    0,
  );
});
test("retry pacing respects seconds and HTTP dates and never retries immediately", () => {
  const now = Date.parse("2026-11-18T18:00:00Z");
  assert.equal(retryDelayMs("415", now), 415000);
  assert.equal(retryDelayMs(new Date(now + 120000).toUTCString(), now), 120000);
  assert.ok(retryDelayMs("garbage", now) >= 60000);
});
test("AI assessments require exact source evidence and cannot silently upgrade missing evidence", () => {
  const sources = assessmentSources(referenceTruth({}), "returns");
  const raw = {
    verdict: "correct",
    reason: "The window matches.",
    expectedAnswer: "30 days from delivery.",
    suggestedFix: "No change needed.",
    confidence: 0.98,
    evidence: [{ sourceId: sources[0].id, quote: sources[0].text }],
  };
  assert.equal(validateAssessment(raw, sources).verdict, "correct");
  assert.throws(() =>
    validateAssessment(
      {
        ...raw,
        evidence: [{ sourceId: sources[0].id, quote: "Made up 90 day rule" }],
      },
      sources,
    ),
  );
  assert.throws(() => validateAssessment({ ...raw, evidence: [] }, sources));
  assert.throws(() => validateAssessment({ ...raw, confidence: 0.5 }, sources));
  assert.throws(() => validateAssessment(raw, []));
});
