import { test } from "node:test";
import assert from "node:assert/strict";
import { billingState } from "../app/services/qa/billing.server";
test("paid access fails closed until owner pricing and verification are configured", async () => {
  const before = process.env.QA_BILLING_ENABLED;
  let calls = 0;
  const admin = {
    graphql: async () => {
      calls++;
      throw new Error("No charge or legacy query permitted.");
    },
  };
  try {
    delete process.env.QA_BILLING_ENABLED;
    assert.equal((await billingState(admin)).allowed, true);
    process.env.QA_BILLING_ENABLED = "1";
    assert.equal((await billingState(admin)).allowed, false);
    assert.equal(calls, 0);
  } finally {
    if (before === undefined) delete process.env.QA_BILLING_ENABLED;
    else process.env.QA_BILLING_ENABLED = before;
  }
});
