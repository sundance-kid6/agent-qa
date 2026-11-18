import { test } from "node:test";
import assert from "node:assert/strict";
import {
  questionRequest,
  assessMerchantAnswer,
} from "../app/services/qa/merchant-question";
import { referenceTruth } from "./fixtures/qa-truth";
const truth = () => referenceTruth({});

test("merchant question input is bounded and topics are explicit", () => {
  assert.equal(
    questionRequest.parse({
      query: "  Can I return this after opening it?  ",
      topic: "returns",
    }).query,
    "Can I return this after opening it?",
  );
  for (const query of ["", "a", "x".repeat(1001)])
    assert.equal(
      questionRequest.safeParse({ query, topic: "returns" }).success,
      false,
    );
  assert.equal(
    questionRequest.safeParse({
      query: "Can I return it?",
      topic: "arbitrary-url",
    }).success,
    false,
  );
});
test("custom wording cannot get an automatic pass by mentioning a matching number", () => {
  const grade = assessMerchantAnswer(
    "returns",
    "Returns accepted for 30 days, including all used items.",
    "answered_unverified",
    truth(),
  );
  assert.equal(grade.verdict, "needs_review");
  assert.ok(grade.evidence.length);
});
test("failed transport and empty answers remain distinct from wrong answers", () => {
  assert.equal(
    assessMerchantAnswer("returns", null, "http_error", truth()).verdict,
    "endpoint_error",
  );
  assert.equal(
    assessMerchantAnswer("returns", null, "empty_answer", truth()).verdict,
    "missing",
  );
});
test("missing source never means the answer passed", () => {
  const t = truth();
  t.policies = [];
  t.policy = { status: "missing", body: null, url: null };
  t.rules = { status: "unavailable", profiles: [], hasNextPage: null };
  assert.equal(
    assessMerchantAnswer("shipping", "Yes, tomorrow.", "answered_unverified", t)
      .verdict,
    "truth_unavailable",
  );
});
