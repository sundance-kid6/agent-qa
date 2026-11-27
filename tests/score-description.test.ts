import test from "node:test";
import assert from "node:assert/strict";
import { scoreDescription } from "../app/services/qa/score-description";
test("15 completed but unscorable answers are not presented as an empty first test", () => {
  assert.equal(
    scoreDescription(null, 15, "complete"),
    "Tests completed, but no answers could be scored. Review the missing information below.",
  );
  assert.equal(
    scoreDescription({ graded: 0, total: 15 }, 15, "complete"),
    "Tests completed, but no answers could be scored. Review the missing information below.",
  );
  assert.equal(
    scoreDescription(null, 0),
    "Run your first test to see results.",
  );
  assert.match(scoreDescription(null, 2, "running"), /in progress/);
  assert.match(scoreDescription(null, 2, "error"), /stopped before completion/);
  assert.match(scoreDescription(null, 0, "error"), /No answers were received/);
  assert.equal(
    scoreDescription({ graded: 7, total: 15 }, 15, "complete"),
    "7 of 15 questions automatically graded",
  );
});
