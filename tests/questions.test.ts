import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FORTY_QUESTIONS,
  BASELINE_QUESTIONS,
  generateStoreQuestions,
  type QuestionCategory,
} from "../app/services/qa/questions.server";
import { resolveCategory } from "../app/services/qa/grader";
import type { ReturnsTruth } from "../app/services/returns-truth.server";

test("Question Builder: baseline and 40-question set sizes", () => {
  assert.equal(BASELINE_QUESTIONS.length, 6);
  assert.equal(FORTY_QUESTIONS.length, 40);

  const ids = new Set(FORTY_QUESTIONS.map((q) => q.id));
  assert.equal(ids.size, 40, "All 40 question IDs must be distinct");
});

test("Question Builder: categories and AI-assistant phrasing", () => {
  const categories: Set<QuestionCategory> = new Set([
    "returns",
    "used-items",
    "cancellation",
    "shipping",
    "pickup",
    "international",
  ]);

  for (const q of FORTY_QUESTIONS) {
    assert.ok(q.id.trim().length > 0, `ID required for ${q.id}`);
    assert.ok(q.query.trim().length > 10, `Query too short for ${q.id}`);
    assert.ok(categories.has(q.category), `Invalid category for ${q.id}`);
    assert.equal(
      resolveCategory(q.id),
      q.category,
      `resolveCategory must map ${q.id} to ${q.category}`,
    );
  }
});

test("Question Builder: includes intentional shopper traps", () => {
  const traps = FORTY_QUESTIONS.filter((q) => q.isTrap);
  assert.ok(traps.length >= 6, "Must contain at least 6 dedicated traps");
  for (const trap of traps) {
    assert.ok(trap.trapDescription, `Trap description required for ${trap.id}`);
  }
});

test("Question Builder: dynamic generation adapts traps to store truth", () => {
  const mockTruth14 = {
    capturedAt: new Date().toISOString(),
    source: "synthetic_fixture",
    shop: "test-shop.myshopify.com",
    policy: { status: "available", body: "30 days", url: "https://test.com" },
    rules: {
      status: "available",
      profiles: [
        {
          id: "p1",
          default: true,
          updatedAt: null,
          returnRules: {
            canAcceptReturns: true,
            returnWindowDays: 14,
            returnWindowStartingFrom: "ITEM_DELIVERY_DATE",
            extendWindowToBusinessDay: false,
          },
        },
      ],
      hasNextPage: false,
    },
    issues: [],
  } as unknown as ReturnsTruth;

  const generated14 = generateStoreQuestions(mockTruth14, { country: "CA" });
  assert.equal(generated14.length, 40);

  const trap14 = generated14.find((q) => q.id === "returns-trap-exceeded");
  assert.ok(trap14);
  assert.match(
    trap14.query,
    /21 days ago/,
    "Trap must ask for 14 + 7 = 21 days",
  );
  assert.match(
    trap14.query,
    /14-day window/,
    "Trap must reference the nominal 14-day window",
  );

  const shipping = generated14.find((q) => q.id === "shipping-standard");
  assert.ok(shipping);
  assert.match(shipping.query, /CA cost/);

  // Test with 30-day window
  const mockTruth30 = {
    ...mockTruth14,
    rules: {
      ...mockTruth14.rules,
      profiles: [
        {
          ...mockTruth14.rules.profiles[0],
          returnRules: {
            ...mockTruth14.rules.profiles[0].returnRules,
            returnWindowDays: 30,
          },
        },
      ],
    },
  } as unknown as ReturnsTruth;

  const generated30 = generateStoreQuestions(mockTruth30, { country: "GB" });
  const trap30 = generated30.find((q) => q.id === "returns-trap-exceeded");
  assert.ok(trap30);
  assert.match(
    trap30.query,
    /37 days ago/,
    "Trap must ask for 30 + 7 = 37 days",
  );
  assert.match(
    trap30.query,
    /30-day window/,
    "Trap must reference the nominal 30-day window",
  );
});
