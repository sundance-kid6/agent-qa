import { test } from "node:test";
import assert from "node:assert/strict";
import {
  effectiveVerdict,
  groupConversations,
  reviewCounts,
  runSummary,
  latestConversationResults,
} from "../app/services/qa/merchant-view";
const result = {
  question: "Can I cancel?",
  answer: "Contact us before shipment.",
  verdict: "needs_review",
};
test("saved human verdict is prominent without changing automated evidence", () => {
  const reviewed = {
    ...result,
    reviewedVerdict: "correct",
    reviewedAt: new Date(),
  };
  assert.equal(effectiveVerdict(reviewed), "correct");
  assert.equal(reviewed.verdict, "needs_review");
  assert.equal(
    effectiveVerdict({ ...reviewed, reviewedAt: null }),
    "needs_review",
  );
});
test("unknowns, missing answers, conflicts and skipped checks never count as passes", () => {
  const counts = reviewCounts(
    [
      "correct",
      "wrong",
      "missing",
      "truth_unavailable",
      "source_conflict",
      "skipped",
      "endpoint_error",
      "needs_review",
    ].map((verdict) => ({ ...result, verdict })),
  );
  assert.equal(counts.passed, 1);
  assert.equal(counts.attention, 7);
  assert.equal(counts.unavailable, 2);
});
const run = (id: string, extras = {}) => ({
  id,
  parentRunId: null,
  requestJson: null,
  createdAt: "2026-11-18T12:00:00Z",
  trigger: "merchant_question",
  status: "complete",
  results: [result],
  ...extras,
});
test("thread totals replace a retested answer without hiding other unresolved questions", () => {
  const first = run("first", {
      results: [result, { ...result, question: "Can I collect it?" }],
    }),
    retest = run("retry", {
      createdAt: "2026-11-18T12:02:00Z",
      results: [{ ...result, verdict: "correct" }],
    });
  const counts = reviewCounts(latestConversationResults([retest, first]));
  assert.equal(counts.passed, 1);
  assert.equal(counts.review, 1);
  assert.equal(counts.attention, 1);
});
test("follow-ups and nested retests stay in the same chronological conversation", () => {
  const a = run("a"),
    b = run("b", {
      createdAt: "2026-11-18T12:01:00Z",
      requestJson: JSON.stringify({
        conversation: { id: "a", title: "Can I cancel?" },
      }),
    }),
    c = run("c", { parentRunId: "b", createdAt: "2026-11-18T12:02:00Z" });
  const groups = groupConversations([c, b, a]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].runs.map((r) => r.id),
    ["a", "b", "c"],
  );
});
test("old independent chats stay separate and missing parents remain readable", () => {
  assert.equal(groupConversations([run("a"), run("b")]).length, 2);
  assert.equal(
    groupConversations([run("c", { parentRunId: "expired" })])[0].id,
    "expired",
  );
  assert.equal(runSummary(run("a")), "0 passed · 1 need attention");
});

test("a supported answer about an unspecified return window still flags the policy gap separately", async () => {
  const { policyInformationNotice } = await import("../app/services/qa/merchant-view");
  assert.match(policyInformationNotice("How long is the return window?", "The store's information doesn't specify a fixed return window.")!, /not specified/);
  assert.match(policyInformationNotice("How many days do I have to return it?", "There is no fixed return window stated.")!, /not specified/);
  assert.equal(policyInformationNotice("How long is the return window?", "You have 30 days from delivery."), null);
  assert.equal(policyInformationNotice("Who pays return shipping?", "The customer pays return shipping."), null);
});
