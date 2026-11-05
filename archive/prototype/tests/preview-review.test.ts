import test from "node:test";
import assert from "node:assert/strict";
import { demoProposals } from "../app/fixtures/proposals.ts";
import { initialDecisions, changeDecision, canApprove } from "../app/models/preview-review.ts";

test("manual edits cannot bypass missing evidence", () => {
  const proposal = demoProposals[2];
  const edited = changeDecision(initialDecisions(demoProposals), proposal, { type: "edit", value: "Invented rating" });
  assert.equal(canApprove(proposal, edited[proposal.id]), false);
  assert.deepEqual(changeDecision(edited, proposal, { type: "approve" }), edited);
});
test("editing an approved proposal returns it to pending without modifying other owners", () => {
  const proposal = demoProposals[0];
  const initial = initialDecisions(demoProposals);
  const approved = changeDecision(initial, proposal, { type: "approve" });
  const edited = changeDecision(approved, proposal, { type: "edit", value: "208 to 240 V" });
  assert.equal(approved[proposal.id].status, "approved");
  assert.equal(edited[proposal.id].status, "pending");
  assert.equal(edited[proposal.id].edited, true);
  assert.deepEqual(edited[demoProposals[1].id], initial[demoProposals[1].id]);
  assert.equal(proposal.suggested, "208–240 V");
});
test("blank edited values cannot be approved even with evidence", () => {
  const proposal = demoProposals[0];
  const edited = changeDecision(initialDecisions(demoProposals), proposal, { type: "edit", value: "   " });
  assert.equal(edited[proposal.id].value, null);
  assert.equal(canApprove(proposal, edited[proposal.id]), false);
});
test("skipping an unresolved variant preserves its value and other decisions", () => {
  const proposal = demoProposals[1];
  const initial = initialDecisions(demoProposals);
  const skipped = changeDecision(initial, proposal, { type: "skip" });
  assert.equal(skipped[proposal.id].status, "skipped");
  assert.equal(skipped[proposal.id].value, null);
  assert.deepEqual(skipped[demoProposals[0].id], initial[demoProposals[0].id]);
});
