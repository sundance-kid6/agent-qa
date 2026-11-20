import { test } from "node:test";
import assert from "node:assert/strict";
import { documentUploadLimit } from "../app/services/documents/limits.server";

test("temporary upload window applies only to the named development store", () => {
  const now = new Date("2026-11-20T16:00:00Z");
  assert.equal(documentUploadLimit("agent-qa-first-install-test.myshopify.com", now), 10);
  assert.equal(documentUploadLimit("merchant.myshopify.com", now), 5);
  assert.equal(documentUploadLimit("agent-qa-first-install-test.myshopify.com.attacker.test", now), 5);
});

test("normal limits restore automatically at the exact expiry", () => {
  const shop = "agent-qa-first-install-test.myshopify.com";
  assert.equal(documentUploadLimit(shop, new Date("2026-11-20T15:26:59Z")), 5);
  assert.equal(documentUploadLimit(shop, new Date("2026-11-20T17:29:59Z")), 10);
  assert.equal(documentUploadLimit(shop, new Date("2026-11-20T17:30:00Z")), 5);
});
